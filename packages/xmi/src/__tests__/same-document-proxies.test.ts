import {
  DynamicEFactoryImpl,
  EClass,
  EcorePackageImpl,
  EList,
  EObject,
  EPackage,
  getProxyURI,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

/**
 * An href into the document itself (`<featured href="#/"/>`) in a reference with an opposite is
 * replaced by its target at the end of the load, as EMF's `XMLHandler.handleForwardReferences`
 * does. The expected values are what EMF 2.42 loads from the same documents and metamodels, run
 * for #101.
 */

class InMemoryUriConverter implements UriConverter {
  private readonly store = new Map<string, Uint8Array>();
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'mem';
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
  put(uri: string, text: string): void {
    this.store.set(uri, new TextEncoder().encode(text));
  }
  text(uri: string): string {
    return new TextDecoder().decode(this.store.get(uri));
  }
}

const header = (nsURI: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="lib" nsURI="${nsURI}" nsPrefix="lib">`;
const STRING = 'ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString';

/** `Book.readers` is a transient opposite of `Library.favourites`. */
const lib3 = `${header('http://example.org/lib101r')}
  <eClassifiers xsi:type="ecore:EClass" name="Library">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="favourites" upperBound="-1" eType="#//Book" eOpposite="#//Book/readers"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="featured" eType="#//Book" eOpposite="#//Book/featuredIn"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="shelved" upperBound="-1" eType="#//Book" eOpposite="#//Book/shelf"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="${STRING}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="readers" upperBound="-1" eType="#//Library" transient="true" eOpposite="#//Library/favourites"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="featuredIn" eType="#//Library" eOpposite="#//Library/featured"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="shelf" eType="#//Library" eOpposite="#//Library/shelved"/>
  </eClassifiers>
</ecore:EPackage>`;

/** `Book.author` (single, IDs) <-> `Writer.books` (many). */
const lib5 = `${header('http://example.org/lib101ids')}
  <eClassifiers xsi:type="ecore:EClass" name="Library">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="writers" upperBound="-1" eType="#//Writer" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="favourites" upperBound="-1" eType="#//Book"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="featured" eType="#//Book"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="id" eType="${STRING}" iD="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="author" eType="#//Writer" eOpposite="#//Writer/books"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Writer">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${STRING}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" eOpposite="#//Book/author"/>
  </eClassifiers>
</ecore:EPackage>`;

async function open(ecore: string, nsURI: string, body: string, rootAttributes = '') {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/lib.ecore', ecore);
  converter.put(
    'mem:/doc.xmi',
    `<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lib="${nsURI}"${rootAttributes}>
${body}
</lib:Library>`
  );
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  const pkg = (await set.getResource(URI.parse('mem:/lib.ecore'), true))!.getContents().get(0) as EPackage;
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);

  const resource = (await set.getResource(URI.parse('mem:/doc.xmi'), true))!;
  const library = resource.getContents().get(0);
  const feature = (className: string, name: string) =>
    (pkg.getEClassifier(className) as EClass).getEStructuralFeature(name)!;
  /** An object as the EMF probes print it: its title, id or name, a proxy by its URI. */
  const label = (o: EObject | undefined): string | undefined => {
    if (o === undefined) return undefined;
    if (o.eIsProxy()) return `proxy(${getProxyURI(o)!.toString()})`;
    if (o === library) return 'Library';
    const named = ['title', 'id', 'name'].map((n) => o.eClass().getEStructuralFeature(n)).find((f) => f);
    return String(o.eGet(named!));
  };
  const get = (o: EObject, className: string, name: string) => {
    const value = o.eGet(feature(className, name));
    return value && typeof (value as EList<EObject>).toArray === 'function'
      ? (value as EList<EObject>).toArray().map(label)
      : label(value as EObject | undefined);
  };
  const contained = (name: string) => (library.eGet(feature('Library', name)) as EList<EObject>).toArray();
  return { converter, set, pkg, resource, library, feature, get, contained };
}

describe('an href into the document itself, as EMF loads it', () => {
  it('is replaced also when the opposite is transient', async () => {
    const { resource, library, get, contained } = await open(
      lib3,
      'http://example.org/lib101r',
      `  <books title="Dune"/>
  <books title="Emma"/>
  <favourites href="#//@books.1"/>
  <favourites href="other3.xmi#//@books.0"/>
  <favourites href="#//@books.0"/>`
    );

    expect(resource.getErrors()).toEqual([]);
    expect(get(library, 'Library', 'favourites')).toEqual(['Emma', 'proxy(mem:/other3.xmi#//@books.0)', 'Dune']);
    for (const book of contained('books')) expect(get(book, 'Book', 'readers')).toEqual(['Library']);
  });

  it('of the wrong type is recorded as an error and stays a proxy; the others are replaced', async () => {
    const { resource, library, get, contained } = await open(
      lib3,
      'http://example.org/lib101r',
      `  <books title="Dune">
    <shelf href="#/"/>
  </books>
  <books title="Emma" shelf="/"/>
  <featured href="#/"/>
  <shelved href="other3.xmi#//@books.0"/>
  <shelved href="#//@books.1"/>
  <shelved href="#//@books.0"/>`
    );

    expect(resource.getErrors().map((e) => e.message)).toEqual([
      "The reference 'mem:/doc.xmi#/' on feature 'featured' names an object of the wrong type.",
    ]);
    expect(get(library, 'Library', 'featured')).toBe('proxy(mem:/doc.xmi#/)');
    expect(get(library, 'Library', 'shelved')).toEqual(['proxy(mem:/other3.xmi#//@books.0)', 'Emma', 'Dune']);
    for (const book of contained('books')) expect(get(book, 'Book', 'shelf')).toBe('Library');
  });

  describe('in a single-valued reference with an opposite, in either order of the document', () => {
    const cases: Array<[string, string, string[]]> = [
      [
        'the writer after the books, listing every book',
        `  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>
  <books id="b2" author="//@writers.0"/>
  <writers name="W" books="b2 b1 b0"/>`,
        ['b2', 'b1', 'b0'],
      ],
      [
        // EMF keeps b0 twice here ([b2, b1, b0, b0]): a list with an opposite keeps each element
        // once in TypeMF (agents/known-issues.md).
        'the writer before the books, listing every book',
        `  <writers name="W" books="b2 b1 b0"/>
  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>
  <books id="b2" author="//@writers.0"/>`,
        ['b2', 'b1', 'b0'],
      ],
      [
        'the writer after the books, only one book naming it',
        `  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1"/>
  <books id="b2"/>
  <writers name="W" books="b2 b0 b1"/>`,
        ['b2', 'b0', 'b1'],
      ],
      [
        'the writer after the books, not listing the book with the href',
        `  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>
  <writers name="W" books="b1"/>`,
        ['b1', 'b0'],
      ],
      [
        'the writer before the books, not listing the book with the href',
        `  <writers name="W" books="b1"/>
  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>`,
        ['b1', 'b0'],
      ],
      [
        // EMF: [b0, b1, b0], with the same duplicate.
        'the writer before the books, the book with the href first in its list',
        `  <writers name="W" books="b0 b1"/>
  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>`,
        ['b0', 'b1'],
      ],
      [
        // EMF: [b1, b0, b2, b0].
        'the writer before the books, the book with the href in the middle of its list',
        `  <writers name="W" books="b1 b0 b2"/>
  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1" author="//@writers.0"/>
  <books id="b2" author="//@writers.0"/>`,
        ['b1', 'b0', 'b2'],
      ],
      [
        // EMF: [b0, b1, b0, b1].
        'the writer before the books, every book with an href',
        `  <writers name="W" books="b0 b1"/>
  <books id="b0">
    <author href="#//@writers.0"/>
  </books>
  <books id="b1">
    <author href="#//@writers.0"/>
  </books>`,
        ['b0', 'b1'],
      ],
    ];

    it.each(cases)('%s', async (_name, body, writerBooks) => {
      const { resource, get, contained } = await open(lib5, 'http://example.org/lib101ids', body);

      expect(resource.getErrors()).toEqual([]);
      const writer = contained('writers')[0]!;
      expect(get(writer, 'Writer', 'books')).toEqual(writerBooks);
      for (const book of contained('books')) expect(get(book, 'Book', 'author')).toBe('W');
    });
  });
});

describe('same-document IDREFs', () => {
  /** Saves a library whose books have the IDs `ids`, all favourites, the first featured. */
  async function saveWithIds(ids: string[]) {
    const { converter, set, pkg, feature } = await open(lib5, 'http://example.org/lib101ids', '');
    const create = (name: string) => pkg.getEFactoryInstance()!.create(pkg.getEClassifier(name) as EClass);
    const library = create('Library');
    const books = ids.map((id) => {
      const book = create('Book');
      book.eSet(feature('Book', 'id'), id);
      return book;
    });
    (library.eGet(feature('Library', 'books')) as EList<EObject>).addAll(books);
    (library.eGet(feature('Library', 'favourites')) as EList<EObject>).addAll(books);
    library.eSet(feature('Library', 'featured'), books[0]);
    const resource = set.createResource(URI.parse('mem:/out.xmi'));
    resource.getContents().add(library);
    await resource.save();
    const xml = converter.text('mem:/out.xmi');
    const body = xml.slice(xml.indexOf('>', xml.indexOf('<lib:Library')) + 1, xml.lastIndexOf('</lib:Library>'));
    const root = /<lib:Library[^>]*>/.exec(xml)![0];
    const favourites = / favourites="([^"]*)"/.exec(root)?.[1];
    const featured = / featured="([^"]*)"/.exec(root)?.[1];
    const reopen = () =>
      open(lib5, 'http://example.org/lib101ids', body, ` favourites="${favourites}" featured="${featured}"`);
    return { favourites, featured, reopen };
  }

  it('writes ordinary IDs bare, as EMF', async () => {
    const saved = await saveWithIds(['b0', 'b1']);
    expect([saved.favourites, saved.featured]).toEqual(['b0 b1', 'b0']);
  });

  it.each([[['pkg::A', 'pkg::B']], [['B#1', 'C#2']], [['http://x/y', 'http://x/z']]])(
    'writes IDs %j, which contain ":" or "#", with "#", which EMF and TypeMF both read back',
    async (ids) => {
      const saved = await saveWithIds(ids);
      expect(saved.favourites).toBe(ids.map((id) => `#${id}`).join(' '));
      expect(saved.featured).toBe(`#${ids[0]}`);

      const { resource, library, get } = await saved.reopen();
      expect(resource.getErrors()).toEqual([]);
      expect(get(library, 'Library', 'favourites')).toEqual(ids);
      expect(get(library, 'Library', 'featured')).toBe(ids[0]);
    }
  );

  it('leaves out a token with an unknown type and loads the rest, recording an error', async () => {
    // IDREFs to an ID with ":" written bare, as Eclipse writes them, so that they read as types.
    const { resource, library, get, contained } = await open(
      lib5,
      'http://example.org/lib101ids',
      `  <books id="http://x/y"/>
  <books id="b1"/>`,
      ' favourites="http://x/y foo:Book other.xmi#b0 b1" featured="http://x/y"'
    );

    // EMF drops these values without an error; TypeMF records one for each.
    expect(resource.getErrors().map((e) => e.message)).toEqual([
      "'http://x/y' on feature 'favourites' left out: a token with ':' and no '#' names a type, and no reference follows it.",
      "Reference 'other.xmi#b0' on feature 'favourites' left out: Could not resolve namespace prefix 'foo' for type token 'foo:Book'.",
      "'http://x/y' on feature 'featured' left out: a token with ':' and no '#' names a type, and no reference follows it.",
    ]);
    expect(contained('books').length).toBe(2);
    expect(get(library, 'Library', 'favourites')).toEqual(['b1']);
    expect(get(library, 'Library', 'featured')).toBeUndefined();
  });
});
