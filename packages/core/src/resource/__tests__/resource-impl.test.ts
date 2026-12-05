import { describe, expect, it } from 'vitest';
import { createInstanceOf } from '../../metamodel/impl/metamodel-helpers.js';
import { EList } from '../../metamodel/types/EList.js';
import { EObject } from '../../metamodel/types/EObject.js';
import { buildSampleMetamodel } from '../../metamodel/__tests__/sample-metamodel.js';
import { ResourceImpl } from '../resource-impl.js';
import { EObjectSerializer } from '../serializer.js';
import { URI } from '../uri.js';
import { UriConverter } from '../uri-converter.js';

function noopResourceDeps(): { converter: UriConverter; serializer: EObjectSerializer } {
  return {
    converter: {
      canHandle: () => true,
      readBinary: async () => new Uint8Array(),
      writeBinary: async () => {},
      exists: async () => true,
    },
    serializer: {
      async serialize(): Promise<Uint8Array> {
        return new Uint8Array();
      },
      async deserialize(): Promise<EObject[]> {
        return [];
      },
      async peekReferencedNsURIs(): Promise<string[]> {
        return [];
      },
    },
  };
}

describe('ResourceImpl.load()', () => {
  it('deserializes again on each sequential call', async () => {
    const { bookClass } = buildSampleMetamodel();
    const uri = URI.parse('mem:sequential.bin');
    let deserializeCallCount = 0;

    const converter: UriConverter = {
      canHandle: () => true,
      readBinary: async () => new Uint8Array(),
      writeBinary: async () => {},
      exists: async () => true,
    };
    const serializer: EObjectSerializer = {
      async serialize(): Promise<Uint8Array> {
        return new Uint8Array();
      },
      async deserialize(): Promise<EObject[]> {
        deserializeCallCount++;
        return [createInstanceOf(bookClass)];
      },
      async peekReferencedNsURIs(): Promise<string[]> {
        return [];
      },
    };

    const resource = new ResourceImpl(uri, serializer, converter);
    await resource.load();
    expect(deserializeCallCount).toBe(1);

    await resource.load();
    expect(deserializeCallCount).toBe(2);
  });

  it('deserializes once for concurrent calls', async () => {
    const { bookClass } = buildSampleMetamodel();
    const uri = URI.parse('mem:concurrent.bin');
    let deserializeCallCount = 0;
    let resolveReadBinary!: () => void;

    const converter: UriConverter = {
      canHandle: () => true,
      readBinary: () => new Promise<Uint8Array>((resolve) => (resolveReadBinary = () => resolve(new Uint8Array()))),
      writeBinary: async () => {},
      exists: async () => true,
    };
    const serializer: EObjectSerializer = {
      async serialize(): Promise<Uint8Array> {
        return new Uint8Array();
      },
      async deserialize(): Promise<EObject[]> {
        deserializeCallCount++;
        return [createInstanceOf(bookClass)];
      },
      async peekReferencedNsURIs(): Promise<string[]> {
        return [];
      },
    };

    const resource = new ResourceImpl(uri, serializer, converter);
    const first = resource.load();
    const second = resource.load();
    resolveReadBinary();
    await Promise.all([first, second]);

    expect(deserializeCallCount).toBe(1);
  });
});

describe('ResourceImpl.getContents() content ownership', () => {
  it('adding a root already owned by another resource removes it from that resource', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resourceA = new ResourceImpl(URI.parse('mem:a.bin'), serializer, converter);
    const resourceB = new ResourceImpl(URI.parse('mem:b.bin'), serializer, converter);
    const book = createInstanceOf(bookClass);

    resourceA.getContents().add(book);
    expect(resourceA.getContents().toArray()).toEqual([book]);

    resourceB.getContents().add(book);
    expect(resourceA.getContents().toArray()).toEqual([]);
    expect(resourceB.getContents().toArray()).toEqual([book]);
  });

  it('adding a contained object as a root removes it from its container', () => {
    const { libraryClass, bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:library.bin'), serializer, converter);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    (library.eGet(libraryClass.getEStructuralFeature('books')!) as { add(item: EObject): void }).add(book);
    expect(book.eContainer()).toBe(library);

    resource.getContents().add(book);

    expect(book.eContainer()).toBeUndefined();
    const books = library.eGet(libraryClass.getEStructuralFeature('books')!) as { toArray(): EObject[] };
    expect(books.toArray()).toEqual([]);
    expect(resource.getContents().toArray()).toEqual([book]);
  });

  it('adding the same root twice does not duplicate it', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:dup.bin'), serializer, converter);
    const book = createInstanceOf(bookClass);

    resource.getContents().add(book);
    resource.getContents().add(book);

    expect(resource.getContents().toArray()).toEqual([book]);
  });

  it('removeAt() past the end throws a RangeError', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:range.bin'), serializer, converter);
    const book = createInstanceOf(bookClass);
    resource.getContents().add(book);

    expect(() => resource.getContents().removeAt(5)).toThrow(RangeError);
    expect(resource.getContents().size()).toBe(1);
    expect(book.eResource() === resource).toBe(true);
  });

  it('add() reports whether the root was added; addUnique() adds a root only once', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:unique.bin'), serializer, converter);
    const book = createInstanceOf(bookClass);

    expect(resource.getContents().add(book)).toBe(true);
    expect(resource.getContents().add(book)).toBe(false);
    resource.getContents().addUnique(book);

    expect(resource.getContents().size()).toBe(1);
  });

  it('addAt() of a root already there throws', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:dup-at.bin'), serializer, converter);
    const book = createInstanceOf(bookClass);
    resource.getContents().add(book);

    expect(() => resource.getContents().addAt(0, book)).toThrow("The 'no duplicates' constraint is violated");
    expect(resource.getContents().size()).toBe(1);
  });

  it('set() replaces a root: the old one leaves the resource, the new one leaves its old owner', () => {
    const { libraryClass, bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:set.bin'), serializer, converter);
    const other = new ResourceImpl(URI.parse('mem:other.bin'), serializer, converter);
    const [oldRoot, fromOther, contained] = [
      createInstanceOf(bookClass),
      createInstanceOf(bookClass),
      createInstanceOf(bookClass),
    ];
    const library = createInstanceOf(libraryClass);
    const books = library.eGet(libraryClass.getEStructuralFeature('books')!) as EList<EObject>;
    books.add(contained);
    resource.getContents().add(oldRoot);
    other.getContents().add(fromOther);

    expect(resource.getContents().set(0, fromOther) === oldRoot).toBe(true);
    expect(oldRoot.eResource() === undefined).toBe(true);
    expect(fromOther.eResource() === resource).toBe(true);
    expect(other.getContents().size()).toBe(0);

    resource.getContents().set(0, contained);
    expect(fromOther.eResource() === undefined).toBe(true);
    expect(contained.eContainer() === undefined).toBe(true);
    expect(contained.eResource() === resource).toBe(true);
    expect(books.size()).toBe(0);
    expect(resource.getContents().get(0) === contained).toBe(true);
  });

  it('set() rejects a root that is at another index', () => {
    const { bookClass } = buildSampleMetamodel();
    const { converter, serializer } = noopResourceDeps();
    const resource = new ResourceImpl(URI.parse('mem:set-dup.bin'), serializer, converter);
    const [a, b] = [createInstanceOf(bookClass), createInstanceOf(bookClass)];
    resource.getContents().addAll([a, b]);

    expect(() => resource.getContents().set(1, a)).toThrow("The 'no duplicates' constraint is violated");
    expect(resource.getContents().get(1) === b).toBe(true);
  });

  it.each(['add', 'set'] as const)(
    'a root of another resource that %s puts into a containment list leaves that resource',
    (operation) => {
      const { libraryClass, bookClass } = buildSampleMetamodel();
      const { converter, serializer } = noopResourceDeps();
      const r1 = new ResourceImpl(URI.parse('mem:r1.bin'), serializer, converter);
      const r2 = new ResourceImpl(URI.parse('mem:r2.bin'), serializer, converter);
      const library = createInstanceOf(libraryClass);
      const book = createInstanceOf(bookClass);
      r1.getContents().add(library);
      r2.getContents().add(book);
      const books = library.eGet(libraryClass.getEStructuralFeature('books')!) as EList<EObject>;

      if (operation === 'add') {
        books.add(book);
      } else {
        books.add(createInstanceOf(bookClass));
        books.set(0, book);
      }

      expect(r2.getContents().size()).toBe(0);
      expect(book.eContainer() === library).toBe(true);
      expect(book.eResource() === r1).toBe(true);
    }
  );
});
