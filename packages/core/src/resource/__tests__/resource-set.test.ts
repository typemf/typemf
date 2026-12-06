import { describe, expect, it } from 'vitest';
import { EClass } from '../../metamodel/types/EClass.js';
import { EcoreFactoryImpl } from '../../metamodel/impl/EcoreFactoryImpl.js';
import { createInstanceOf } from '../../metamodel/impl/metamodel-helpers.js';
import { EObject } from '../../metamodel/types/EObject.js';
import { EReference } from '../../metamodel/types/EReference.js';
import { buildSampleMetamodel } from '../../metamodel/__tests__/sample-metamodel.js';
import { computeFragment } from '../eobject-address.js';
import { createProxy, getProxyURI } from '../proxy.js';
import { Resource } from '../resource.js';
import { ResourceFactory } from '../resource-factory.js';
import { ResourceImpl } from '../resource-impl.js';
import { ResourceSetImpl } from '../resource-set-impl.js';
import { getResourceOf } from '../resource-utils.js';
import { EObjectSerializer } from '../serializer.js';
import { URI } from '../uri.js';
import { UriConverter } from '../uri-converter.js';

/**
 * Minimal serializer for testing Resource and ResourceSet. Classifiers are
 * looked up among the test's EClasses, and only cross-resource
 * non-containment references are supported.
 */
function buildFixtureIo(bookClass: EClass, libraryClass: EClass) {
  const eClassByName = new Map<string, EClass>([
    ['Book', bookClass],
    ['Library', libraryClass],
  ]);

  function serializeObject(obj: EObject, sourceResource: Resource): unknown {
    const json: Record<string, unknown> = { $eClass: obj.eClass().getName() };
    for (const feature of obj.eClass().getEAllStructuralFeatures()) {
      if (!obj.eIsSet(feature)) continue;
      const isReference = 'isContainment' in feature;
      if (!isReference) {
        json[feature.getName()!] = obj.eGet(feature);
        continue;
      }
      const refFeature = feature as EReference;
      if (feature.isMany()) {
        const children = obj.eGet(feature) as Iterable<EObject>;
        json[feature.getName()!] = [...children].map((c) => serializeObject(c, sourceResource));
      } else if (refFeature.isContainment()) {
        json[feature.getName()!] = serializeObject(obj.eGet(feature) as EObject, sourceResource);
      } else {
        const target = obj.eGet(feature) as EObject;
        const targetResource = getResourceOf(target);
        if (!targetResource || targetResource === sourceResource) {
          throw new Error('Fixture serializer does not support same-resource non-containment references.');
        }
        json[feature.getName()!] = { $ref: target.fullId(), $refResource: targetResource.getURI().toString() };
      }
    }
    return json;
  }

  function deserializeObject(json: Record<string, unknown>, resource: Resource): EObject {
    const eClass = eClassByName.get(json.$eClass as string);
    if (!eClass) throw new Error(`Unknown $eClass '${json.$eClass as string}' in fixture data.`);
    const obj = createInstanceOf(eClass);
    for (const feature of eClass.getEAllStructuralFeatures()) {
      if (!(feature.getName()! in json)) continue;
      const raw = json[feature.getName()!];
      const isReference = 'isContainment' in feature;
      if (!isReference) {
        obj.eSet(feature, raw);
        continue;
      }
      const refFeature = feature as EReference;
      if (feature.isMany()) {
        const list = obj.eGet(feature) as { add(item: EObject): void };
        for (const childJson of raw as Record<string, unknown>[]) {
          list.add(deserializeObject(childJson, resource));
        }
      } else if (refFeature.isContainment()) {
        obj.eSet(feature, deserializeObject(raw as Record<string, unknown>, resource));
      } else {
        const { $ref, $refResource } = raw as { $ref: string; $refResource: string };
        const proxyEClass = refFeature.getEType() as EClass;
        obj.eSet(feature, createProxy(proxyEClass, URI.parse($refResource).withFragment($ref)));
      }
    }
    return obj;
  }

  const serializer: EObjectSerializer = {
    async serialize(roots: EObject[], resource: Resource): Promise<Uint8Array> {
      const json = roots.map((r) => serializeObject(r, resource));
      return new TextEncoder().encode(JSON.stringify(json));
    },
    async deserialize(content: Uint8Array, resource: Resource): Promise<EObject[]> {
      const json = JSON.parse(new TextDecoder().decode(content)) as Record<string, unknown>[];
      return json.map((r) => deserializeObject(r, resource));
    },
    async peekReferencedNsURIs(): Promise<string[]> {
      return [];
    },
  };

  const factory: ResourceFactory = {
    createResource: (uri: URI) => new ResourceImpl(uri, serializer),
  };

  return { factory };
}

class InMemoryUriConverter implements UriConverter {
  private readonly store = new Map<string, Uint8Array>();

  constructor(private readonly scheme: string = 'mem') {}

  canHandle(uri: URI): boolean {
    return uri.getScheme() === this.scheme;
  }

  async readBinary(uri: URI): Promise<Uint8Array> {
    const content = this.store.get(uri.trimFragment().toString());
    if (!content) throw new Error(`No content stored for '${uri.toString()}'.`);
    return content;
  }

  async writeBinary(uri: URI, content: Uint8Array): Promise<void> {
    this.store.set(uri.trimFragment().toString(), content);
  }

  async exists(uri: URI): Promise<boolean> {
    return this.store.has(uri.trimFragment().toString());
  }
}

describe('ResourceSet + Resource (via an in-memory fixture format)', () => {
  it('saves and reloads a single resource with containment', async () => {
    const { bookClass, libraryClass, booksRef, titleAttr } = buildSampleMetamodel();
    const { factory } = buildFixtureIo(bookClass, libraryClass);
    const converter = new InMemoryUriConverter();

    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(converter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);

    const uri = URI.parse('mem:library-a');
    const resource = resourceSet.createResource(uri);

    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(item: EObject): void }).add(book);
    resource.getContents().add(library);

    await resource.save();

    const freshSet = new ResourceSetImpl();
    freshSet.getUriConverterRegistry().register(converter);
    freshSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);
    const reloaded = await freshSet.getResource(uri, true);

    expect(reloaded).toBeDefined();
    expect(reloaded!.isLoaded()).toBe(true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBooks = reloadedLibrary.eGet(booksRef) as Iterable<EObject>;
    expect([...reloadedBooks]).toHaveLength(1);
    expect([...reloadedBooks][0]!.eGet(titleAttr)).toBe('Dune');
  });

  it('creates a proxy for a cross-resource reference, and resolves it lazily via ResourceSet', async () => {
    const sample = buildSampleMetamodel();
    const { bookClass, libraryClass, booksRef, featuredBookRef, titleAttr } = sample;
    const { factory } = buildFixtureIo(bookClass, libraryClass);
    const converter = new InMemoryUriConverter();

    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(converter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);

    // Resource A: a Library containing the actual Book.
    const uriA = URI.parse('mem:library-a');
    const resourceA = resourceSet.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(item: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    // Resource B: a different Library whose featuredBook points at the Book in A.
    const uriB = URI.parse('mem:library-b');
    const resourceB = resourceSet.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    // Fresh ResourceSet, loading ONLY resource B.
    const freshSet = new ResourceSetImpl();
    freshSet.getUriConverterRegistry().register(converter);
    freshSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);
    const loadedB = await freshSet.getResource(uriB, true);
    const loadedLibraryB = loadedB!.getContents().get(0);

    const featuredBook = loadedLibraryB.eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);
    expect(freshSet.getResources()).toHaveLength(1); // A not loaded yet

    const resolved = await freshSet.resolve(featuredBook);

    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
    expect(freshSet.getResources()).toHaveLength(2); // A got loaded on demand
  });

  it('resolve() is a no-op for a non-proxy object', async () => {
    const { bookClass, titleAttr } = buildSampleMetamodel();
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');

    const resourceSet = new ResourceSetImpl();
    const result = await resourceSet.resolve(book);
    expect(result).toBe(book);
  });

  it('resolve() resolves a proxy into a registered package by nsURI without loading a resource', async () => {
    const { bookClass, libraryClass } = buildSampleMetamodel();
    const pkg = bookClass.getEPackage()!;
    const nsURI = pkg.getNsURI()!;

    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(pkg);

    // No ResourceFactory is registered, so loading a document would throw.
    const classifierProxy = createProxy(bookClass, URI.parse(`${nsURI}#//Library`));
    const resolvedClassifier = await resourceSet.resolve(classifierProxy);
    expect(resolvedClassifier).toBe(libraryClass);

    const featureProxy = createProxy(bookClass, URI.parse(`${nsURI}#//Library/books`));
    const resolvedFeature = await resourceSet.resolve(featureProxy);
    expect((resolvedFeature as EReference).getName()).toBe('books');
  });

  it('resolve() follows a name path into nested subpackages of a registered package', async () => {
    const factory = new EcoreFactoryImpl();
    const root = factory.createEPackage();
    root.setName('root');
    root.setNsURI('https://example.org/root');
    const api = factory.createEPackage();
    api.setName('api');
    const inner = factory.createEPackage();
    inner.setName('inner');
    const detail = factory.createEClass();
    detail.setName('Detail');
    const kind = factory.createEEnum();
    kind.setName('Kind');
    const open = factory.createEEnumLiteral();
    open.setName('OPEN');
    kind.getELiterals().add(open);
    root.getESubpackages().add(api);
    api.getESubpackages().add(inner);
    inner.getEClassifiers().add(detail);
    inner.getEClassifiers().add(kind);

    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(root);

    const detailProxy = createProxy(detail, URI.parse('https://example.org/root#//api/inner/Detail'));
    expect(await resourceSet.resolve(detailProxy)).toBe(detail);
    const literalProxy = createProxy(detail, URI.parse('https://example.org/root#//api/inner/Kind/OPEN'));
    expect(await resourceSet.resolve(literalProxy)).toBe(open);
  });

  it('resolve() follows a name path to an overloaded operation and its parameter', async () => {
    const factory = new EcoreFactoryImpl();
    const pkg = factory.createEPackage();
    pkg.setName('api');
    pkg.setNsURI('https://example.org/api');
    const problem = factory.createEClass();
    problem.setName('Problem');
    const solve = factory.createEOperation();
    solve.setName('solve');
    const overload = factory.createEOperation();
    overload.setName('solve');
    const limit = factory.createEParameter();
    limit.setName('limit');
    overload.getEParameters().add(limit);
    problem.getEOperations().add(solve);
    problem.getEOperations().add(overload);
    pkg.getEClassifiers().add(problem);

    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(pkg);
    const resolve = (fragment: string) =>
      resourceSet.resolve(createProxy(problem, URI.parse(`https://example.org/api#${fragment}`)));

    expect(await resolve('//Problem/solve')).toBe(solve);
    expect(await resolve('//Problem/solve.1')).toBe(overload);
    expect(await resolve('//Problem/solve.1/limit')).toBe(limit);
  });

  it('resolve() throws for a fragment that matches nothing in a registered package', async () => {
    const { bookClass } = buildSampleMetamodel();
    const pkg = bookClass.getEPackage()!;
    const nsURI = pkg.getNsURI()!;

    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(pkg);

    const proxy = createProxy(bookClass, URI.parse(`${nsURI}#//NoSuchClassifier`));
    await expect(resourceSet.resolve(proxy)).rejects.toThrow(/did not match anything in the registered package/);
  });

  it('createResource throws a clear error when no factory is registered', () => {
    const resourceSet = new ResourceSetImpl();
    expect(() => resourceSet.createResource(URI.parse('mem:whatever'))).toThrow(/No ResourceFactory registered/);
  });

  it('load() throws a clear error when the resource has no UriConverter available', async () => {
    const { bookClass, libraryClass } = buildSampleMetamodel();
    const { factory } = buildFixtureIo(bookClass, libraryClass);
    const resourceSet = new ResourceSetImpl();
    resourceSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);
    // Deliberately no converter registered.
    const resource = resourceSet.createResource(URI.parse('mem:no-converter'));
    await expect(resource.load()).rejects.toThrow(/no UriConverter available/);
  });

  it('resolves a cross-resource proxy addressed by a positional path', async () => {
    // Without an ID the fragment is a positional path such as "/0/books/0".
    const { bookClass, libraryClass, booksRef, featuredBookRef } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();

    const serializer: EObjectSerializer = {
      async serialize(roots: EObject[], resource: Resource): Promise<Uint8Array> {
        const json = roots.map((r) => serializeWithPositionalRefs(r, roots, resource));
        return new TextEncoder().encode(JSON.stringify(json));
      },
      async deserialize(content: Uint8Array, resource: Resource): Promise<EObject[]> {
        const json = JSON.parse(new TextDecoder().decode(content)) as Record<string, unknown>[];
        return json.map((r) => deserializeWithPositionalRefs(r, resource));
      },
      async peekReferencedNsURIs(): Promise<string[]> {
        return [];
      },
    };

    function serializeWithPositionalRefs(obj: EObject, roots: EObject[], sourceResource: Resource): unknown {
      const json: Record<string, unknown> = { $eClass: obj.eClass().getName() };
      for (const feature of obj.eClass().getEAllStructuralFeatures()) {
        if (!obj.eIsSet(feature)) continue;
        const isReference = 'isContainment' in feature;
        if (!isReference) {
          json[feature.getName()!] = obj.eGet(feature);
          continue;
        }
        const refFeature = feature as EReference;
        if (feature.isMany()) {
          const children = [...(obj.eGet(feature) as Iterable<EObject>)];
          json[feature.getName()!] = children.map((c) => serializeWithPositionalRefs(c, roots, sourceResource));
        } else if (refFeature.isContainment()) {
          json[feature.getName()!] = serializeWithPositionalRefs(obj.eGet(feature) as EObject, roots, sourceResource);
        } else {
          const target = obj.eGet(feature) as EObject;
          const targetResource = getResourceOf(target)!;
          const targetRoots = targetResource.getContents().toArray();
          json[feature.getName()!] = {
            $ref: `${targetResource.getURI().toString()}#${computeFragment(target, targetRoots)}`,
          };
        }
      }
      return json;
    }

    function deserializeWithPositionalRefs(json: Record<string, unknown>, resource: Resource): EObject {
      const eClass = json.$eClass === 'Book' ? bookClass : libraryClass;
      const obj = createInstanceOf(eClass);
      for (const feature of eClass.getEAllStructuralFeatures()) {
        if (!(feature.getName()! in json)) continue;
        const raw = json[feature.getName()!];
        const isReference = 'isContainment' in feature;
        if (!isReference) {
          obj.eSet(feature, raw);
          continue;
        }
        const refFeature = feature as EReference;
        if (feature.isMany()) {
          const list = obj.eGet(feature) as { add(item: EObject): void };
          for (const childJson of raw as Record<string, unknown>[]) {
            list.add(deserializeWithPositionalRefs(childJson, resource));
          }
        } else if (refFeature.isContainment()) {
          obj.eSet(feature, deserializeWithPositionalRefs(raw as Record<string, unknown>, resource));
        } else {
          const { $ref } = raw as { $ref: string };
          obj.eSet(feature, createProxy(bookClass, URI.parse($ref)));
        }
      }
      return obj;
    }

    const factory: ResourceFactory = { createResource: (uri) => new ResourceImpl(uri, serializer) };
    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(converter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);

    const uriA = URI.parse('mem:library-a');
    const resourceA = resourceSet.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const untitledBook = createInstanceOf(bookClass); // deliberately no title -> no ID
    (libraryA.eGet(booksRef) as { add(item: EObject): void }).add(untitledBook);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b');
    const resourceB = resourceSet.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, untitledBook);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const freshSet = new ResourceSetImpl();
    freshSet.getUriConverterRegistry().register(converter);
    freshSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);
    const loadedB = await freshSet.getResource(uriB, true);
    const proxy = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(proxy.eIsProxy()).toBe(true);
    expect(getProxyURI(proxy)!.toString()).toBe('mem:library-a#/0/books/0');

    const resolved = await freshSet.resolve(proxy);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eClass()).toBe(bookClass);
  });

  it('supports two different transports registered in the same ResourceSet at once', async () => {
    const { bookClass, libraryClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const { factory } = buildFixtureIo(bookClass, libraryClass);

    const localConverter = new InMemoryUriConverter('local');
    const networkConverter = new InMemoryUriConverter('net');

    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(localConverter);
    resourceSet.getUriConverterRegistry().register(networkConverter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('local', factory);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('net', factory);

    // The Book lives behind the "network" transport.
    const netUri = URI.parse('net:library-remote');
    const netResource = resourceSet.createResource(netUri);
    const remoteLibrary = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (remoteLibrary.eGet(booksRef) as { add(item: EObject): void }).add(book);
    netResource.getContents().add(remoteLibrary);
    await netResource.save();

    // The referencing Library lives behind the "local" transport.
    const localUri = URI.parse('local:library-here');
    const localResource = resourceSet.createResource(localUri);
    const localLibrary = createInstanceOf(libraryClass);
    localLibrary.eSet(featuredBookRef, book);
    localResource.getContents().add(localLibrary);
    await localResource.save();

    // A fresh set, still with both converters registered, loading only
    // the "local" document and resolving across to the "net" one.
    const freshSet = new ResourceSetImpl();
    freshSet.getUriConverterRegistry().register(localConverter);
    freshSet.getUriConverterRegistry().register(networkConverter);
    freshSet.getResourceFactoryRegistry().registerForProtocol('local', factory);
    freshSet.getResourceFactoryRegistry().registerForProtocol('net', factory);

    const loadedLocal = await freshSet.getResource(localUri, true);
    expect(freshSet.getResources()).toHaveLength(1); // net resource not loaded yet

    const featuredBook = loadedLocal!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
    expect(freshSet.getResources()).toHaveLength(2); // net resource loaded on demand, via its own converter
  });

  it("resolve() defers to the target resource's own serializer.resolveFragment() when it provides one", async () => {
    // The serializer uses its own fragment syntax ("CUSTOM:<index>").
    const { bookClass, libraryClass, booksRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter('custom');

    const customSerializer: EObjectSerializer = {
      async serialize(): Promise<Uint8Array> {
        return new TextEncoder().encode('marker'); // content is irrelevant to this test
      },
      async deserialize(): Promise<EObject[]> {
        const library = createInstanceOf(libraryClass);
        const book = createInstanceOf(bookClass);
        book.eSet(titleAttr, 'Dune');
        (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
        return [library];
      },
      async peekReferencedNsURIs(): Promise<string[]> {
        return [];
      },
      resolveFragment(fragment: string, roots: EObject[]): EObject | undefined {
        if (!fragment.startsWith('CUSTOM:')) return undefined;
        const index = Number(fragment.slice('CUSTOM:'.length));
        return roots[0] ? [...roots[0].eAllContents()][index] : undefined;
      },
    };
    const factory: ResourceFactory = { createResource: (uri) => new ResourceImpl(uri, customSerializer) };

    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(converter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('custom', factory);

    const targetResource = resourceSet.createResource(URI.parse('custom:target'));
    await targetResource.save(); // writes the marker bytes via the converter

    const proxy = createProxy(bookClass, URI.parse('custom:target#CUSTOM:0'));
    const resolved = await resourceSet.resolve(proxy);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
  });

  it('resolveFeature() writes the resolved object back into the referencing feature and fires RESOLVE', async () => {
    const sample = buildSampleMetamodel();
    const { bookClass, libraryClass, booksRef, featuredBookRef, titleAttr } = sample;
    const { factory } = buildFixtureIo(bookClass, libraryClass);
    const converter = new InMemoryUriConverter();

    const resourceSet = new ResourceSetImpl();
    resourceSet.getUriConverterRegistry().register(converter);
    resourceSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);

    const uriA = URI.parse('mem:library-a');
    const resourceA = resourceSet.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(item: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b');
    const resourceB = resourceSet.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const freshSet = new ResourceSetImpl();
    freshSet.getUriConverterRegistry().register(converter);
    freshSet.getResourceFactoryRegistry().registerForProtocol('mem', factory);
    const loadedB = await freshSet.getResource(uriB, true);
    const loadedLibraryB = loadedB!.getContents().get(0);

    const beforeResolve = loadedLibraryB.eGet(featuredBookRef) as EObject;
    expect(beforeResolve.eIsProxy()).toBe(true);

    const notifications: unknown[] = [];
    loadedLibraryB.onDidChange((n) => notifications.push(n));

    const resolved = await freshSet.resolveFeature(loadedLibraryB, featuredBookRef);

    expect((resolved as EObject).eIsProxy()).toBe(false);
    // The container's OWN stored reference is now the resolved object - a later, plain eGet
    // sees it too, with no further resolve() call needed.
    expect(loadedLibraryB.eGet(featuredBookRef)).toBe(resolved);
    expect(notifications).toEqual([
      {
        eventType: 'RESOLVE',
        notifier: loadedLibraryB,
        feature: featuredBookRef,
        oldValue: beforeResolve,
        newValue: resolved,
        position: undefined,
        wasSet: true,
      },
    ]);
  });

  it('resolveFeature() is a no-op for an already-resolved feature', async () => {
    const { bookClass, titleAttr } = buildSampleMetamodel();
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');

    const resourceSet = new ResourceSetImpl();
    const result = await resourceSet.resolveFeature(book, titleAttr);
    expect(result).toBe('Dune');
  });
});

describe('getResourceOf()', () => {
  it('finds the resource of a contained object through its root', () => {
    const { libraryClass, bookClass, booksRef } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(item: unknown): void }).add(book);

    const resource = new ResourceImpl(URI.parse('mem:lib.xmi'), {
      serialize: async () => new Uint8Array(),
      deserialize: async () => [],
      peekReferencedNsURIs: async () => [],
    });
    resource.getContents().add(library);

    expect(getResourceOf(library)).toBe(resource);
    expect(getResourceOf(book)).toBe(resource);
  });

  it('returns undefined for an object that was never added to any resource at all', () => {
    const { bookClass } = buildSampleMetamodel();
    const orphan = createInstanceOf(bookClass);
    expect(getResourceOf(orphan)).toBeUndefined();
  });
});

describe('EObject.eResource()', () => {
  it('a root answers its own Resource, and a contained object answers its root’s', () => {
    const { libraryClass, bookClass, booksRef } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(item: unknown): void }).add(book);

    const resource = new ResourceImpl(URI.parse('mem:lib.xmi'), {
      serialize: async () => new Uint8Array(),
      deserialize: async () => [],
      peekReferencedNsURIs: async () => [],
    });
    resource.getContents().add(library);

    expect(library.eResource()).toBe(resource);
    expect(book.eResource()).toBe(resource);
  });

  it('is undefined for an object never added to any resource', () => {
    const { bookClass } = buildSampleMetamodel();
    const orphan = createInstanceOf(bookClass);
    expect(orphan.eResource()).toBeUndefined();
  });

  it('follows a root moved to a different resource - the old resource no longer claims it', () => {
    const { libraryClass } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const noopSerializer = {
      serialize: async () => new Uint8Array(),
      deserialize: async () => [],
      peekReferencedNsURIs: async () => [],
    };
    const resourceA = new ResourceImpl(URI.parse('mem:a.xmi'), noopSerializer);
    const resourceB = new ResourceImpl(URI.parse('mem:b.xmi'), noopSerializer);
    resourceA.getContents().add(library);
    expect(library.eResource()).toBe(resourceA);

    resourceB.getContents().add(library);

    expect(library.eResource()).toBe(resourceB);
    expect(resourceA.getContents().toArray()).toEqual([]);
  });
});
