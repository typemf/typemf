import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EList,
  EObject,
  getProxyURI,
  EPackage,
  EPackageImpl,
  EReferenceImpl,
  EStructuralFeature,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';
import { buildSampleMetamodel } from './sample-metamodel.js';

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
}

function newResourceSet(converter: UriConverter): ResourceSetImpl {
  const rs = new ResourceSetImpl();
  rs.getUriConverterRegistry().register(converter);
  registerXmiFormat(rs.getResourceFactoryRegistry());
  return rs;
}

function newResourceSetWithEcore(converter: UriConverter): ResourceSetImpl {
  const rs = newResourceSet(converter);
  rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  return rs;
}

describe('XmiSerializer', () => {
  it('round-trips attributes and containment, with namespaces declared on the root', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, titleAttr, publishedAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.xmi');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    book.eSet(publishedAttr, new Date('1965-08-01T00:00:00.000Z'));
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resource.getContents().add(library);
    await resource.save();

    const raw = new TextDecoder().decode(await converter.readBinary(uri));
    expect(raw).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(raw).toContain('xmi:version="2.0"');
    expect(raw).toContain('xmlns:xmi="http://www.omg.org/XMI"');
    expect(raw).toContain('xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"');
    expect(raw).toContain('xmlns:lib="https://typemf.dev/samples/library"');
    expect(raw).toContain('<lib:Library');
    expect(raw).toContain('title="Dune"');
    expect(raw).toContain('published="1965-08-01T00:00:00.000+0000"');
    // Like EMF's default, no xmi:id is written.
    expect(raw).not.toContain('xmi:id');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBook = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)][0]!;
    expect(reloadedBook.eGet(titleAttr)).toBe('Dune');
    expect(reloadedBook.eGet(publishedAttr)).toBeInstanceOf(Date);
    expect((reloadedBook.eGet(publishedAttr) as Date).toISOString()).toBe('1965-08-01T00:00:00.000Z');
  });

  it('serializes a same-document reference to an ID-bearing target as a plain attribute value', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.xmi');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
    library.eSet(featuredBookRef, book);
    resource.getContents().add(library);
    await resource.save();

    const raw = new TextDecoder().decode(await converter.readBinary(uri));
    // An IDREF without "#", as EMF writes it in an XMI file (an .ecore file writes "#Dune").
    expect(raw).toContain('featuredBook="Dune"');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBooks = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)];
    expect(reloadedLibrary.eGet(featuredBookRef)).toBe(reloadedBooks[0]);
  });

  it('falls back to the positional "//@feature.index" fragment when the target has no ID', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.xmi');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const untitledBook = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(v: EObject): void }).add(untitledBook);
    library.eSet(featuredBookRef, untitledBook);
    resource.getContents().add(library);
    await resource.save();

    const raw = new TextDecoder().decode(await converter.readBinary(uri));
    expect(raw).toContain('featuredBook="//@books.0"');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBooks = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)];
    expect(reloadedLibrary.eGet(featuredBookRef)).toBe(reloadedBooks[0]);
  });

  it('serializes a cross-document reference as <feature href="..."/> and resolves it lazily', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:library-a.xmi');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b.xmi');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const rawB = new TextDecoder().decode(await converter.readBinary(uriB));
    expect(rawB).toContain('<featuredBook href="library-a.xmi#Dune"/>');
    expect(rawB).not.toContain('featuredBook="'); // not the attribute form

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    expect(freshSet.getResources()).toHaveLength(1);

    const featuredBook = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
    expect(freshSet.getResources()).toHaveLength(2);
  });

  it('writes and reads a relative href across directories, in both directions', async () => {
    // Two documents in different directories, referencing each other - EMF's own default href
    // form, not the full file:// paths every earlier test above already covers.
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:a/sub/library-a.xmi');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);

    const uriB = URI.parse('mem:b/library-b.xmi');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);

    await resourceA.save();
    await resourceB.save();

    const rawB = new TextDecoder().decode(await converter.readBinary(uriB));
    expect(rawB).toContain('<featuredBook href="../a/sub/library-a.xmi#Dune"/>');

    // Reading the relative href back resolves against library-b.xmi's own URI, not library-a's.
    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    const featuredBook = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
  });

  it('keeps references between documents working after their folder is moved', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:/old/a/sub/library-a.xmi');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:/old/b/library-b.xmi');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const refOf = async (uri: URI) =>
      /featuredBook href="([^"]*)"/.exec(new TextDecoder().decode(await converter.readBinary(uri)))?.[1];
    expect(await refOf(uriB)).toBe('../a/sub/library-a.xmi#Dune');

    // Move both documents to another folder.
    const movedA = URI.parse('mem:/new/a/sub/library-a.xmi');
    const movedB = URI.parse('mem:/new/b/library-b.xmi');
    await converter.writeBinary(movedA, await converter.readBinary(uriA));
    await converter.writeBinary(movedB, await converter.readBinary(uriB));

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(movedB, true);
    const featuredBook = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(getProxyURI(featuredBook)?.trimFragment().toString()).toBe(movedA.toString());

    // Saved again without loading the target, the reference stays relative.
    await loadedB!.save();
    expect(await refOf(movedB)).toBe(await refOf(uriB));

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
    expect(resolved.eResource()?.getURI().toString()).toBe(movedA.toString());
  });

  it('reads a relative cross-document reference written the attribute-form way (externally-authored)', async () => {
    // Our own writer always uses the href-child-element form for a non-containment reference
    // (see the "not the attribute form" assertion above) - this is the OTHER convention real,
    // externally-authored XMI uses just as often (e.g. "featured="other.xmi#Dune""), hand-written
    // here since nothing in this suite produces it.
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:a/sub/library-a.xmi');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:b/library-b.xmi');
    await converter.writeBinary(
      uriB,
      new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" ' +
          'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
          'xmlns:lib="https://typemf.dev/samples/library" featuredBook="../a/sub/library-a.xmi#Dune"/>'
      )
    );

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    const featuredBook = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
  });

  it('emits xsi:type on the href element for a polymorphic cross-document reference', async () => {
    const { libraryPackage, libraryClass, audioBookClass, booksRef, featuredBookRef, titleAttr, narratorAttr } =
      buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:library-a.xmi');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const audioBook = createInstanceOf(audioBookClass);
    audioBook.eSet(titleAttr, 'Dune');
    audioBook.eSet(narratorAttr, 'Simon Vance');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(audioBook);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b.xmi');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, audioBook);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const rawB = new TextDecoder().decode(await converter.readBinary(uriB));
    expect(rawB).toContain('<featuredBook xsi:type="lib:AudioBook" href="library-a.xmi#Dune"/>');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    const proxy = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(proxy.eClass()).toBe(audioBookClass); // correct even before resolving

    const resolved = await freshSet.resolve(proxy);
    expect(resolved.eClass()).toBe(audioBookClass);
    expect(resolved.eGet(narratorAttr)).toBe('Simon Vance');
  });

  it('emits xsi:type on the nested containment element for a polymorphic containment reference', async () => {
    const { libraryPackage, libraryClass, audioBookClass, booksRef, titleAttr, narratorAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.xmi');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const audioBook = createInstanceOf(audioBookClass);
    audioBook.eSet(titleAttr, 'Dune');
    audioBook.eSet(narratorAttr, 'Simon Vance');
    (library.eGet(booksRef) as { add(v: EObject): void }).add(audioBook);
    resource.getContents().add(library);
    await resource.save();

    const raw = new TextDecoder().decode(await converter.readBinary(uri));
    expect(raw).toContain('<books xsi:type="lib:AudioBook" title="Dune" narrator="Simon Vance"/>');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedBook = [...(reloaded!.getContents().get(0).eGet(booksRef) as Iterable<EObject>)][0]!;
    expect(reloadedBook.eClass()).toBe(audioBookClass);
    expect(reloadedBook.eGet(narratorAttr)).toBe('Simon Vance');
  });

  it('round-trips a many-valued EAttribute as repeated child elements', async () => {
    const { libraryPackage, bookClass, titleAttr } = buildSampleMetamodel();
    const { EAttributeImpl } = await import('@typemf/core');
    const tagsAttr = new EAttributeImpl();
    tagsAttr.setName('tags');
    tagsAttr.setEType(titleAttr.getEType());
    tagsAttr.setUpperBound(-1);
    tagsAttr.setFeatureID(50);
    tagsAttr.setEContainingClass(bookClass);
    bookClass.getEStructuralFeatures().add(tagsAttr);

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const uri = URI.parse('mem:book.xmi');
    const resource = rs.createResource(uri);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (book.eGet(tagsAttr) as { add(v: unknown): void }).add('sci-fi');
    (book.eGet(tagsAttr) as { add(v: unknown): void }).add('classic');
    resource.getContents().add(book);
    await resource.save();

    const raw = new TextDecoder().decode(await converter.readBinary(uri));
    expect(raw).toContain('<tags>sci-fi</tags>');
    expect(raw).toContain('<tags>classic</tags>');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedBook = reloaded!.getContents().get(0);
    expect([...(reloadedBook.eGet(tagsAttr) as Iterable<string>)]).toEqual(['sci-fi', 'classic']);
  });

  describe('duplicates in a unique list, as Eclipse writes them', () => {
    // Library gets tags : EString[*] (unique) and favourites : Book[*] (non-containment).
    function libraryWithLists() {
      const model = buildSampleMetamodel();
      const tagsAttr = new EAttributeImpl();
      tagsAttr.setName('tags');
      tagsAttr.setEType(model.titleAttr.getEType());
      tagsAttr.setUpperBound(-1);
      tagsAttr.setEContainingClass(model.libraryClass);
      model.libraryClass.getEStructuralFeatures().add(tagsAttr);
      const favouritesRef = new EReferenceImpl();
      favouritesRef.setName('favourites');
      favouritesRef.setEType(model.bookClass);
      favouritesRef.setUpperBound(-1);
      favouritesRef.setEContainingClass(model.libraryClass);
      model.libraryClass.getEStructuralFeatures().add(favouritesRef);
      return { ...model, tagsAttr, favouritesRef };
    }

    async function load(xml: string) {
      const model = libraryWithLists();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(model.libraryPackage);
      const uri = URI.parse('mem:duplicates.xmi');
      await converter.writeBinary(uri, new TextEncoder().encode(xml));
      const resource = (await rs.getResource(uri, true))!;
      const library = resource.getContents().get(0);
      return { ...model, converter, rs, uri, resource, library };
    }

    const header = `<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lib="https://typemf.dev/samples/library"`;

    it('keeps a value written twice in a unique attribute and saves it back', async () => {
      const { converter, uri, resource, library, tagsAttr } = await load(`${header}>
  <tags>a</tags>
  <tags>a</tags>
  <tags>b</tags>
</lib:Library>`);

      expect((library.eGet(tagsAttr) as EList<string>).toArray()).toEqual(['a', 'a', 'b']);
      expect(resource.getWarnings()).toEqual([]);

      await resource.save();
      const raw = new TextDecoder().decode(await converter.readBinary(uri));
      expect(raw.match(/<tags>a<\/tags>/g)).toHaveLength(2);
    });

    it('keeps a reference written twice and saves it back', async () => {
      const { converter, uri, resource, library, favouritesRef, booksRef } = await load(`${header}
    favourites="//@books.0 //@books.0">
  <books title="Dune"/>
</lib:Library>`);

      const book = (library.eGet(booksRef) as EList<EObject>).get(0);
      const favourites = (library.eGet(favouritesRef) as EList<EObject>).toArray();
      expect(favourites.map((f) => f === book)).toEqual([true, true]);

      await resource.save();
      const raw = new TextDecoder().decode(await converter.readBinary(uri));
      expect(raw).toMatch(/favourites="(\S+) \1"/);
    });

    it('loads a many-to-many link written at both ends once on each end, as EMF does', async () => {
      const model = libraryWithLists();
      const readersRef = new EReferenceImpl();
      readersRef.setName('readers');
      readersRef.setEType(model.libraryClass);
      readersRef.setUpperBound(-1);
      readersRef.setEContainingClass(model.bookClass);
      model.bookClass.getEStructuralFeatures().add(readersRef);
      readersRef.setEOpposite(model.favouritesRef);
      model.favouritesRef.setEOpposite(readersRef);
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(model.libraryPackage);
      const uri = URI.parse('mem:both-ends.xmi');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(`${header} favourites="//@books.0">
  <books title="Dune" readers="/"/>
</lib:Library>`)
      );

      const library = (await rs.getResource(uri, true))!.getContents().get(0);
      const book = (library.eGet(model.booksRef) as EList<EObject>).get(0);

      expect((library.eGet(model.favouritesRef) as EList<EObject>).size()).toBe(1);
      expect((book.eGet(readersRef) as EList<EObject>).size()).toBe(1);
    });

    it('resolves an href that is only a fragment into the same document', async () => {
      const { rs, library, favouritesRef, booksRef } = await load(`${header}>
  <books title="Dune"/>
  <favourites href="#//@books.0"/>
</lib:Library>`);

      const proxy = (library.eGet(favouritesRef) as EList<EObject>).get(0);
      expect(getProxyURI(proxy)?.toString()).toBe('mem:duplicates.xmi#//@books.0');
      const favourites = (await rs.resolveFeature(library, favouritesRef)) as EList<EObject>;
      expect(favourites.get(0) === (library.eGet(booksRef) as EList<EObject>).get(0)).toBe(true);
    });

    it('saves a proxy into the same document as an href with only the fragment, as EMF', async () => {
      const { converter, uri, resource } = await load(`${header}>
  <books title="Dune"/>
  <favourites href="#//@books.0"/>
</lib:Library>`);

      await resource.save();
      const raw = new TextDecoder().decode(await converter.readBinary(uri));
      expect(raw).toContain('<favourites href="#//@books.0"/>');
    });

    it('loads an empty href, as Eclipse writes it, as a proxy for the document itself', async () => {
      const { converter, uri, resource, library, favouritesRef } = await load(`${header}>
  <books title="Dune"/>
  <favourites href=""/>
</lib:Library>`);

      expect(resource.getErrors()).toEqual([]);
      const proxy = (library.eGet(favouritesRef) as EList<EObject>).get(0);
      expect(proxy.eIsProxy()).toBe(true);
      expect(getProxyURI(proxy)?.toString()).toBe('mem:duplicates.xmi');

      await resource.save();
      const raw = new TextDecoder().decode(await converter.readBinary(uri));
      expect(raw).toContain('<favourites href=""/>');
    });

    it('keeps an object of the document in a list that also holds a proxy into another file', async () => {
      const { converter, uri, resource } = await load(`${header} favourites="//@books.0">
  <books title="Dune"/>
  <favourites href="other.xmi#//@books.0"/>
</lib:Library>`);

      await resource.save();
      const raw = new TextDecoder().decode(await converter.readBinary(uri));
      // The book's ID (its title in the sample metamodel) as the fragment, with the "#".
      expect(raw).toContain('<favourites href="#Dune"/>');

      // Loaded back as a proxy into the document, as EMF loads an href, which resolves to the book.
      const { rs, library, favouritesRef, booksRef } = await load(raw);
      const favourites = (library.eGet(favouritesRef) as EList<EObject>).toArray();
      expect(favourites.map((f) => getProxyURI(f)?.toString())).toEqual([
        'mem:duplicates.xmi#Dune',
        'mem:other.xmi#//@books.0',
      ]);
      const book = (library.eGet(booksRef) as EList<EObject>).get(0);
      expect((await rs.resolve(favourites[0]!)) === book).toBe(true);
    });
  });

  describe('an href into the document itself in a two-way reference, as EMF', () => {
    /**
     *   Library: books : Book[*] (containment), favourites : Book[*] <-> Book.readers : Library[*],
     *            plain : Book[*] (no opposite)
     * The expected lists are what EMF 2.42 loads from the same documents, run for #101.
     */
    function readersModel() {
      const pkg = new EPackageImpl();
      pkg.setName('lib');
      pkg.setNsURI('http://example.org/lib101q');
      pkg.setNsPrefix('lib');
      const cls = (name: string) => {
        const c = new EClassImpl();
        c.setName(name);
        pkg.getEClassifiers().add(c);
        c.setEPackage(pkg);
        return c;
      };
      const [library, book] = [cls('Library'), cls('Book')];
      const ref = (owner: EClassImpl, name: string, type: EClassImpl, containment = false) => {
        const r = new EReferenceImpl();
        r.setName(name);
        r.setEType(type);
        r.setUpperBound(-1);
        r.setContainment(containment);
        r.setEContainingClass(owner);
        owner.getEStructuralFeatures().add(r);
        return r;
      };
      const books = ref(library, 'books', book, true);
      const favourites = ref(library, 'favourites', book);
      const plain = ref(library, 'plain', book);
      const title = new EAttributeImpl();
      title.setName('title');
      title.setEType(EcorePackageImpl.eINSTANCE.getEString());
      title.setEContainingClass(book);
      book.getEStructuralFeatures().add(title);
      const readers = ref(book, 'readers', library);
      favourites.setEOpposite(readers);
      readers.setEOpposite(favourites);
      pkg.setEFactoryInstance(new DynamicEFactoryImpl());
      return { pkg, books, favourites, plain, title, readers };
    }

    async function load(body: string) {
      const model = readersModel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(model.pkg);
      const uri = URI.parse('mem:two-way.xmi');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lib="http://example.org/lib101q">
${body}
</lib:Library>`)
      );
      const resource = (await rs.getResource(uri, true))!;
      const library = resource.getContents().get(0);
      const label = (o: EObject) => (o.eIsProxy() ? getProxyURI(o)!.toString() : o.eGet(model.title));
      const labels = (o: EObject, feature: EReferenceImpl) => (o.eGet(feature) as EList<EObject>).toArray().map(label);
      const book = (i: number) => (library.eGet(model.books) as EList<EObject>).get(i);
      return { ...model, converter, uri, resource, library, labels, book };
    }

    it('moves the object the other end added to the place of the proxy', async () => {
      const { library, favourites, readers, labels, book } = await load(`  <books title="Dune" readers="/"/>
  <books title="Emma"/>
  <favourites href="#//@books.0"/>
  <favourites href="other.xmi#//@books.0"/>`);

      expect(labels(library, favourites)).toEqual(['Dune', 'mem:other.xmi#//@books.0']);
      expect((book(0).eGet(readers) as EList<EObject>).toArray()).toEqual([library]);
    });

    it('does so for each proxy, in the order of the document', async () => {
      const { library, favourites, labels } = await load(`  <books title="Dune" readers="/"/>
  <books title="Emma" readers="/"/>
  <favourites href="other.xmi#//@books.0"/>
  <favourites href="#//@books.1"/>
  <favourites href="#//@books.0"/>`);

      expect(labels(library, favourites)).toEqual(['mem:other.xmi#//@books.0', 'Emma', 'Dune']);
    });

    it('replaces the proxy by its target at both ends when the other end is not written', async () => {
      const { library, favourites, readers, labels, book } = await load(`  <books title="Dune"/>
  <favourites href="other.xmi#//@books.0"/>
  <favourites href="#//@books.0"/>`);

      expect(labels(library, favourites)).toEqual(['mem:other.xmi#//@books.0', 'Dune']);
      expect((book(0).eGet(readers) as EList<EObject>).toArray()).toEqual([library]);
    });

    it('keeps the proxy in a reference without an opposite', async () => {
      const { library, plain, labels } = await load(`  <books title="Dune"/>
  <plain href="#//@books.0"/>`);

      expect(labels(library, plain)).toEqual(['mem:two-way.xmi#//@books.0']);
    });

    it('keeps the number of entries across save and load', async () => {
      const first = await load(`  <books title="Dune" readers="/"/>
  <favourites href="#//@books.0"/>
  <favourites href="other.xmi#//@books.0"/>`);
      await first.resource.save();
      const saved = new TextDecoder().decode(await first.converter.readBinary(first.uri));
      const body = saved.slice(
        saved.indexOf('>', saved.indexOf('<lib:Library')) + 1,
        saved.lastIndexOf('</lib:Library>')
      );

      const second = await load(body);
      expect(second.labels(second.library, second.favourites)).toEqual(['Dune', 'mem:other.xmi#//@books.0']);
    });
  });

  describe('two-way reference lists keep the order of the document', () => {
    /**
     *   Library: books : Book[*] (containment), writers : Writer[*] (containment)
     *   Book:    authors : Writer[*] <-> Writer.writes : Book[*]
     *            mainAuthor : Writer <-> Writer.main : Book[*]
     */
    function writersModel() {
      const pkg = new EPackageImpl();
      pkg.setName('lib');
      pkg.setNsURI('http://example.org/lib');
      pkg.setNsPrefix('lib');
      const cls = (name: string) => {
        const c = new EClassImpl();
        c.setName(name);
        pkg.getEClassifiers().add(c);
        c.setEPackage(pkg);
        return c;
      };
      const [library, book, writer] = [cls('Library'), cls('Book'), cls('Writer')];
      const ref = (owner: EClassImpl, name: string, type: EClassImpl, many: boolean, containment = false) => {
        const r = new EReferenceImpl();
        r.setName(name);
        r.setEType(type);
        r.setUpperBound(many ? -1 : 1);
        r.setContainment(containment);
        r.setEContainingClass(owner);
        owner.getEStructuralFeatures().add(r);
        return r;
      };
      const link = (a: EReferenceImpl, b: EReferenceImpl) => {
        a.setEOpposite(b);
        b.setEOpposite(a);
      };
      const books = ref(library, 'books', book, true, true);
      ref(library, 'writers', writer, true, true);
      const title = new EAttributeImpl();
      title.setName('title');
      title.setEType(EcorePackageImpl.eINSTANCE.getEString());
      title.setEContainingClass(book);
      book.getEStructuralFeatures().add(title);
      const authors = ref(book, 'authors', writer, true);
      const mainAuthor = ref(book, 'mainAuthor', writer, false);
      const writes = ref(writer, 'writes', book, true);
      const main = ref(writer, 'main', book, true);
      link(authors, writes);
      link(mainAuthor, main);
      pkg.setEFactoryInstance(new DynamicEFactoryImpl());
      return { pkg, books, title, writes, main };
    }

    async function loadAndSave(body: string) {
      const model = writersModel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(model.pkg);
      const uri = URI.parse('mem:writers.xmi');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lib="http://example.org/lib">
${body}
</lib:Library>`;
      await converter.writeBinary(uri, new TextEncoder().encode(xml));
      const resource = (await rs.getResource(uri, true))!;
      const library = resource.getContents().get(0);
      const writer = (library.eGet(library.eClass().getEStructuralFeature('writers')!) as EList<EObject>).get(0);
      const titlesOf = (feature: EReferenceImpl) =>
        (writer.eGet(feature) as EList<EObject>).map((b) => b.eGet(model.title));
      const loaded = { writes: titlesOf(model.writes), main: titlesOf(model.main) };
      await resource.save();
      const saved = new TextDecoder().decode(await converter.readBinary(uri));
      return { loaded, saved };
    }

    // Eclipse writes both ends; here the books come before their writer in the document.
    it('a many-to-many list read after its other end', async () => {
      const { loaded, saved } = await loadAndSave(`  <books title="b0" authors="//@writers.0"/>
  <books title="b1" authors="//@writers.0"/>
  <writers writes="//@books.1 //@books.0"/>`);
      expect(loaded.writes).toEqual(['b1', 'b0']);
      expect(saved).toMatch(/writes="#?\/\/@books\.1 #?\/\/@books\.0"/);
    });

    it('a one-to-many list read after its other end, with a duplicate dropped', async () => {
      const { loaded } = await loadAndSave(`  <books title="b0" mainAuthor="//@writers.0"/>
  <books title="b1" mainAuthor="//@writers.0"/>
  <writers main="//@books.1 //@books.0 //@books.1"/>`);
      expect(loaded.main).toEqual(['b1', 'b0']);
    });

    it('a list read before its other end', async () => {
      const { loaded } = await loadAndSave(`  <writers writes="//@books.1 //@books.0"/>
  <books title="b0" authors="//@writers.0"/>
  <books title="b1" authors="//@writers.0"/>`);
      expect(loaded.writes).toEqual(['b1', 'b0']);
    });
  });

  it('rejects saving more than one root', async () => {
    const { libraryPackage, libraryClass } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const resource = rs.createResource(URI.parse('mem:two-roots.xmi'));
    resource.getContents().add(createInstanceOf(libraryClass));
    resource.getContents().add(createInstanceOf(libraryClass));
    await expect(resource.save()).rejects.toThrow(/only supports exactly one root/);
  });

  it('resolves a same-document reference written with a leading "#"', async () => {
    const { libraryPackage, bookClass } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const raw = `<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0"
    xmlns:xmi="http://www.omg.org/XMI"
    xmlns:lib="https://typemf.dev/samples/library"
    featuredBook="#Dune">
  <books title="Dune"/>
</lib:Library>`;
    await converter.writeBinary(URI.parse('mem:hash-prefixed.xmi'), new TextEncoder().encode(raw));

    const resource = await rs.getResource(URI.parse('mem:hash-prefixed.xmi'), true);
    const library = resource!.getContents().get(0);
    const feature = library.eClass().getEStructuralFeature('featuredBook')!;
    const featured = library.eGet(feature) as EObject;
    expect(featured.eClass()).toBe(bookClass);
    const titleAttr = bookClass.getEStructuralFeature('title')!;
    expect(featured.eGet(titleAttr)).toBe('Dune');
  });

  it('loads an attribute reference with a type and an absolute URI as a proxy', async () => {
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);

    const raw = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0"
    xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="sample" nsURI="https://example.com/sample" nsPrefix="sample">
  <eClassifiers xsi:type="ecore:EClass" name="Thing">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" lowerBound="1"
        eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
  </eClassifiers>
</ecore:EPackage>`;
    await converter.writeBinary(URI.parse('mem:absolute-uri-ref.ecore'), new TextEncoder().encode(raw));

    const resource = await rs.getResource(URI.parse('mem:absolute-uri-ref.ecore'), true);
    const pkg = resource!.getContents().get(0) as unknown as EPackage;
    const thingClass = pkg.getEClassifier('Thing') as EClass;
    const labelAttr = thingClass.getEStructuralFeature('label') as EStructuralFeature;
    const eTypeProxy = labelAttr.getEType() as EObject;

    expect(eTypeProxy.eIsProxy()).toBe(true);

    const resolved = await rs.resolve(eTypeProxy);
    expect(resolved).toBe(EcorePackageImpl.eINSTANCE.getEString());
    expect((resolved as EClass).getName()).toBe('EString');
  });

  it("writes xsi:schemaLocation relative to the document when the root's package was loaded from a file", async () => {
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);

    const ecoreXml = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="variability" nsURI="https://example.com/variability" nsPrefix="variability">
  <eClassifiers xsi:type="ecore:EClass" name="FeatureModel"/>
</ecore:EPackage>`;
    await converter.writeBinary(URI.parse('mem:dir/model.ecore'), new TextEncoder().encode(ecoreXml));

    const pkgResource = await rs.getResource(URI.parse('mem:dir/model.ecore'), true);
    const pkg = pkgResource!.getContents().get(0) as unknown as EPackage;
    const featureModelClass = pkg.getEClassifier('FeatureModel') as EClass;
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    // A loaded classifier doesn't know its package yet.
    (featureModelClass as unknown as { setEPackage(p: EPackage): void }).setEPackage(pkg);
    const root = createInstanceOf(featureModelClass);

    // Same directory as the .ecore file: Eclipse writes just the file name.
    const docResource = rs.createResource(URI.parse('mem:dir/instance.xmi'));
    docResource.getContents().add(root);
    const bytes = await docResource.getSerializer().serialize(docResource.getContents().toArray(), docResource);
    const xml = new TextDecoder().decode(bytes);

    expect(xml).toContain('xsi:schemaLocation="https://example.com/variability model.ecore"');
  });

  it("omits xsi:schemaLocation when the root's package has no resource", async () => {
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);

    const { bookClass } = buildSampleMetamodel();
    const book = createInstanceOf(bookClass);
    const docResource = rs.createResource(URI.parse('mem:dir/instance.xmi'));
    docResource.getContents().add(book);
    const bytes = await docResource.getSerializer().serialize(docResource.getContents().toArray(), docResource);
    const xml = new TextDecoder().decode(bytes);

    expect(xml).not.toContain('schemaLocation');
  });

  describe('name paths into subpackages', () => {
    const ROOT = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="root" nsURI="https://example.org/root" nsPrefix="root">
  <eSubpackages name="api" nsURI="https://example.org/root/api" nsPrefix="api">
    <eClassifiers xsi:type="ecore:EClass" name="Problem">
      <eOperations name="emptySolution" eType="#//api/Solution"/>
      <eStructuralFeatures xsi:type="ecore:EReference" name="detail" eType="#//api/inner/Detail"/>
    </eClassifiers>
    <eClassifiers xsi:type="ecore:EClass" name="Solution"/>
    <eSubpackages name="inner" nsURI="https://example.org/root/api/inner" nsPrefix="inner">
      <eClassifiers xsi:type="ecore:EClass" name="Detail"/>
    </eSubpackages>
  </eSubpackages>
</ecore:EPackage>`;

    const OTHER = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="other" nsURI="https://example.org/other" nsPrefix="other">
  <eClassifiers xsi:type="ecore:EClass" name="User">
    <eStructuralFeatures xsi:type="ecore:EReference" name="detail" eType="ecore:EClass root.ecore#//api/inner/Detail"/>
  </eClassifiers>
</ecore:EPackage>`;

    const rootUri = URI.parse('mem:/models/root.ecore');

    async function setUp() {
      const converter = new InMemoryUriConverter();
      await converter.writeBinary(rootUri, new TextEncoder().encode(ROOT));
      await converter.writeBinary(URI.parse('mem:/models/other.ecore'), new TextEncoder().encode(OTHER));
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
      return { converter, rs };
    }

    function elements(root: EPackage) {
      const api = root.getESubpackages().get(0);
      const inner = api.getESubpackages().get(0);
      const problem = api.getEClassifier('Problem') as EClass;
      return {
        solution: api.getEClassifier('Solution'),
        detail: inner.getEClassifier('Detail'),
        emptySolution: problem.getEOperations().get(0),
        detailRef: problem.getEStructuralFeature('detail')!,
      };
    }

    it('resolves same-document references at any depth', async () => {
      const { rs } = await setUp();
      const resource = await rs.getResource(rootUri, true);

      expect(resource!.getErrors()).toEqual([]);
      const { solution, detail, emptySolution, detailRef } = elements(
        resource!.getContents().get(0) as unknown as EPackage
      );
      expect(emptySolution.getEType()).toBe(solution);
      expect(detailRef.getEType()).toBe(detail);
    });

    it('resolves a reference from another document', async () => {
      const { rs } = await setUp();
      const other = await rs.getResource(URI.parse('mem:/models/other.ecore'), true);
      const user = (other!.getContents().get(0) as unknown as EPackage).getEClassifier('User') as EClass;
      const proxy = user.getEStructuralFeature('detail')!.getEType() as EObject;

      const resolved = await rs.resolve(proxy);

      const root = (await rs.getResource(rootUri, false))!.getContents().get(0) as unknown as EPackage;
      expect(resolved).toBe(elements(root).detail);
    });

    it('writes name paths and reads them back', async () => {
      const { converter, rs } = await setUp();
      const resource = await rs.getResource(rootUri, true);
      const savedUri = URI.parse('mem:/models/saved.ecore');
      const saved = rs.createResource(savedUri);
      saved.getContents().addAll(resource!.getContents().toArray());
      await saved.save();

      const xml = new TextDecoder().decode(await converter.readBinary(savedUri));
      expect(xml).toContain('eType="#//api/Solution"');
      expect(xml).toContain('eType="#//api/inner/Detail"');

      const reloaded = await newResourceSetWithEcore(converter).getResource(savedUri, true);
      expect(reloaded!.getErrors()).toEqual([]);
      const { solution, emptySolution } = elements(reloaded!.getContents().get(0) as unknown as EPackage);
      expect(emptySolution.getEType()).toBe(solution);
    });
  });

  describe('diagnostics instead of silent data loss or an aborted load', () => {
    it('an unknown attribute is recorded as a warning, and the rest of the object still loads', async () => {
      const { libraryPackage, bookClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:unknown-attr.xmi');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="UTF-8"?>' +
            '<lib:Book xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" ' +
            'xmlns:lib="https://typemf.dev/samples/library" title="Dune" publisher="Ace"/>'
        )
      );

      const resource = rs.createResource(uri);
      await resource.load();

      const book = resource.getContents().get(0);
      expect(book.eClass()).toBe(bookClass);
      expect(book.eGet(titleAttr)).toBe('Dune');
      expect(resource.getWarnings()).toHaveLength(1);
      expect(resource.getWarnings()[0]!.message).toContain("Unknown attribute 'publisher'");
    });

    it('an unknown child element is recorded as a warning, and the rest of the object still loads', async () => {
      const { libraryPackage, bookClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:unknown-element.xmi');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="UTF-8"?>' +
            '<lib:Book xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" ' +
            'xmlns:lib="https://typemf.dev/samples/library" title="Dune"><publisher>Ace</publisher></lib:Book>'
        )
      );

      const resource = rs.createResource(uri);
      await resource.load();

      const book = resource.getContents().get(0);
      expect(book.eClass()).toBe(bookClass);
      expect(book.eGet(titleAttr)).toBe('Dune');
      expect(resource.getWarnings()).toHaveLength(1);
      expect(resource.getWarnings()[0]!.message).toContain('Unknown element <publisher>');
    });

    it('an unresolved same-document reference is recorded as an error, left unset, and the rest of the document still loads', async () => {
      const { libraryPackage, libraryClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:unresolved-ref.xmi');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          '<?xml version="1.0" encoding="UTF-8"?>' +
            '<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" ' +
            'xmlns:lib="https://typemf.dev/samples/library" featuredBook="does-not-exist">' +
            '<books title="Dune"/>' +
            '</lib:Library>'
        )
      );

      const resource = rs.createResource(uri);
      await resource.load();

      const library = resource.getContents().get(0);
      expect(library.eClass()).toBe(libraryClass);
      const books = [...(library.eGet(libraryClass.getEStructuralFeature('books')!) as Iterable<EObject>)];
      expect(books).toHaveLength(1);
      expect(books[0]!.eGet(titleAttr)).toBe('Dune');
      expect(library.eIsSet(libraryClass.getEStructuralFeature('featuredBook')!)).toBe(false);
      expect(resource.getErrors()).toHaveLength(1);
      expect(resource.getErrors()[0]!.message).toContain("Unresolved same-document reference 'does-not-exist'");
    });
  });
});

describe('data values', () => {
  function counterPackage() {
    const ecore = EcorePackageImpl.eINSTANCE;
    const counter = new EClassImpl();
    counter.setName('Counter');
    const count = new EAttributeImpl();
    count.setName('count');
    count.setEType(ecore.getELong());
    counter.getEStructuralFeatures().add(count);
    const pkg = new EPackageImpl();
    pkg.setName('counters');
    pkg.setNsURI('https://typemf.dev/samples/counters');
    pkg.setNsPrefix('cnt');
    pkg.getEClassifiers().add(counter);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    return { pkg, counter, count };
  }

  it('round-trips an ELong beyond the range of a JavaScript number exactly', async () => {
    const { pkg, counter, count } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:counter.xmi');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(counter);
    obj.eSet(count, 9007199254740993n);
    resource.getContents().add(obj);
    await resource.save();

    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = await fresh.getResource(uri, true);
    expect(loaded!.getContents().get(0).eGet(count)).toBe(9007199254740993n);
  });

  it('records an invalid value as an error, leaves the feature unset and loads the rest', async () => {
    const { pkg, counter, count } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:invalid.xmi');
    await converter.writeBinary(
      uri,
      new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?><cnt:Counter xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:cnt="https://typemf.dev/samples/counters" count="twelve"/>'
      )
    );

    const resource = rs.createResource(uri);
    await resource.load();

    const obj = resource.getContents().get(0);
    expect(obj.eClass()).toBe(counter);
    expect(obj.eIsSet(count)).toBe(false);
    expect(resource.getErrors()).toHaveLength(1);
    expect(resource.getErrors()[0]!.message).toContain("'twelve' is not a valid value of the datatype 'ELong'");
  });
});

describe('blank documents', () => {
  it.each([
    ['an empty file', ''],
    ['whitespace only', ' \n\t\r\n'],
    ['a byte order mark only', '\uFEFF'],
  ])('loads %s as a document without roots and without errors', async (_name, text) => {
    const converter = new InMemoryUriConverter();
    const uri = URI.parse('mem:blank.xmi');
    await converter.writeBinary(uri, new TextEncoder().encode(text));
    const resource = await newResourceSet(converter).getResource(uri, true);

    expect(resource!.isLoaded()).toBe(true);
    expect(resource!.getContents().isEmpty()).toBe(true);
    expect(resource!.getErrors()).toEqual([]);
  });
});
