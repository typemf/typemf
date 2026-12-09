import {
  createInstanceOf,
  createProxy,
  DynamicEFactoryImpl,
  EAnnotation,
  EAttributeImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EDataTypeImpl,
  EList,
  EObject,
  getProxyURI,
  EPackage,
  EPackageImpl,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerJsonFormat } from '../json-resource-factory.js';
import { decodeAttributeValue, encodeAttributeValue } from '../json-serializer.js';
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
  registerJsonFormat(rs.getResourceFactoryRegistry());
  return rs;
}

describe('JsonSerializer', () => {
  it('round-trips attributes and containment and writes $namespaces and $roots', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, titleAttr, publishedAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    book.eSet(publishedAttr, new Date('1965-08-01T00:00:00.000Z'));
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resource.getContents().add(library);

    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$namespaces).toEqual({ lib: 'https://typemf.dev/samples/library' });
    expect(raw.$roots[0].$eClass).toEqual({ namespace: 'lib', name: 'Library' });
    expect(raw.$roots[0].books[0].title).toBe('Dune');
    expect(raw.$roots[0].books[0].published).toBe('1965-08-01T00:00:00.000Z'); // ISO string, not a Date

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBook = (reloadedLibrary.eGet(booksRef) as Iterable<EObject>)[Symbol.iterator]().next()
      .value as EObject;
    expect(reloadedBook.eGet(titleAttr)).toBe('Dune');
    expect(reloadedBook.eGet(publishedAttr)).toBeInstanceOf(Date);
    expect((reloadedBook.eGet(publishedAttr) as Date).toISOString()).toBe('1965-08-01T00:00:00.000Z');
  });

  it('serializes a same-resource non-containment reference by ID as "#fullId"', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
    library.eSet(featuredBookRef, book);
    resource.getContents().add(library);

    await resource.save();
    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].featuredBook).toEqual({ $ref: '#Book_Dune' });

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBooks = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)];
    const reloadedFeatured = reloadedLibrary.eGet(featuredBookRef) as EObject;
    expect(reloadedFeatured).toBe(reloadedBooks[0]); // same object identity, not a copy
  });

  it('falls back to a positional path when the target has no ID', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uri = URI.parse('mem:library-a.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const untitledBook = createInstanceOf(bookClass); // no title -> no ID set
    (library.eGet(booksRef) as { add(v: EObject): void }).add(untitledBook);
    library.eSet(featuredBookRef, untitledBook);
    resource.getContents().add(library);

    await resource.save();
    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].featuredBook).toEqual({ $ref: '#/0/books/0' });

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedBooks = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)];
    expect(reloadedLibrary.eGet(featuredBookRef)).toBe(reloadedBooks[0]);
  });

  it('creates a cross-resource proxy and resolves it lazily, also before the target is loaded', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:library-a.json');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b.json');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uriB)));
    expect(raw.$roots[0].featuredBook.$ref).toBe('library-a.json#Book_Dune');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    expect(freshSet.getResources()).toHaveLength(1); // A not loaded yet

    const loadedLibraryB = loadedB!.getContents().get(0);
    const featuredBook = loadedLibraryB.eGet(featuredBookRef) as EObject;
    expect(featuredBook.eIsProxy()).toBe(true);

    const resolved = await freshSet.resolve(featuredBook);
    expect(resolved.eIsProxy()).toBe(false);
    expect(resolved.eGet(titleAttr)).toBe('Dune');
    expect(freshSet.getResources()).toHaveLength(2);
  });

  it("loads a reference typed Ecore's EObject into another document (#87)", async () => {
    const converter = new InMemoryUriConverter();
    const put = (uri: string, roots: unknown[]) =>
      converter.writeBinary(
        URI.parse(uri),
        new TextEncoder().encode(
          JSON.stringify({ $namespaces: { ecore: EcorePackageImpl.eINSTANCE.getNsURI() }, $roots: roots })
        )
      );
    await put('mem:/annotation.json', [
      { $eClass: { namespace: 'ecore', name: 'EAnnotation' }, references: [{ $ref: 'node.json#/0' }] },
    ]);
    await put('mem:/node.json', [{ $eClass: { namespace: 'ecore', name: 'EClass' }, name: 'Node' }]);
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);

    const resource = (await rs.getResource(URI.parse('mem:/annotation.json'), true))!;
    expect(resource.getErrors()).toEqual([]);
    const references = (resource.getContents().get(0) as EAnnotation).getReferences();
    expect(references.size()).toBe(1);
    expect(references.get(0).eIsProxy()).toBe(true);
    expect(references.get(0).eClass().getName()).toBe('EObject');

    expect((await rs.resolveAll(resource)).map((u) => u.error.message)).toEqual([]);
    expect((references.get(0) as EClass).getName()).toBe('Node');
  });

  it('keeps the eGenericType of a metamodel that also has an eType, as TypeMF saved it before (#66)', async () => {
    const converter = new InMemoryUriConverter();
    const ecore = EcorePackageImpl.eINSTANCE;
    const type = (name: string) => ({ $ref: `${ecore.getNsURI()}#//${name}` });
    const doc = {
      $namespaces: { ecore: ecore.getNsURI() },
      $roots: [
        {
          $eClass: { namespace: 'ecore', name: 'EPackage' },
          name: 'p',
          eClassifiers: [
            {
              $eClass: { namespace: 'ecore', name: 'EClass' },
              name: 'A',
              eStructuralFeatures: [
                {
                  $eClass: { namespace: 'ecore', name: 'EAttribute' },
                  name: 'kind',
                  eType: type('EJavaClass'),
                  eGenericType: {
                    $eClass: { namespace: 'ecore', name: 'EGenericType' },
                    eClassifier: type('EJavaClass'),
                    eTypeArguments: [{ $eClass: { namespace: 'ecore', name: 'EGenericType' } }],
                  },
                },
              ],
            },
          ],
        },
      ],
    };
    await converter.writeBinary(URI.parse('mem:/p.json'), new TextEncoder().encode(JSON.stringify(doc)));
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(ecore);

    const resource = (await rs.getResource(URI.parse('mem:/p.json'), true))!;

    expect(resource.getErrors()).toEqual([]);
    const pkg = resource.getContents().get(0) as EPackage;
    const kind = (pkg.getEClassifier('A') as EClass).getEStructuralFeature('kind')!;
    expect(kind.getEGenericType()?.getETypeArguments().size()).toBe(1);
    expect((await rs.resolveAll(resource)).map((u) => u.error.message)).toEqual([]);
    expect(kind.getEType() === ecore.getEJavaClass()).toBe(true);
  });

  it('keeps references between documents working after their folder is moved', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, featuredBookRef, titleAttr } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:/old/a/sub/library-a.json');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(book);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:/old/b/library-b.json');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    libraryB.eSet(featuredBookRef, book);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const refOf = async (uri: URI) =>
      JSON.parse(new TextDecoder().decode(await converter.readBinary(uri))).$roots[0].featuredBook.$ref;
    expect(await refOf(uriB)).toBe('../a/sub/library-a.json#Book_Dune');

    // Move both documents to another folder.
    const movedA = URI.parse('mem:/new/a/sub/library-a.json');
    const movedB = URI.parse('mem:/new/b/library-b.json');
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

  it("writes $eClass on a $ref only when the target's type differs from the feature type", async () => {
    const { libraryPackage, libraryClass, audioBookClass, booksRef, featuredBookRef, titleAttr, narratorAttr } =
      buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);

    const uriA = URI.parse('mem:library-a.json');
    const resourceA = rs.createResource(uriA);
    const libraryA = createInstanceOf(libraryClass);
    const audioBook = createInstanceOf(audioBookClass);
    audioBook.eSet(titleAttr, 'Dune');
    audioBook.eSet(narratorAttr, 'Simon Vance');
    (libraryA.eGet(booksRef) as { add(v: EObject): void }).add(audioBook);
    resourceA.getContents().add(libraryA);
    await resourceA.save();

    const uriB = URI.parse('mem:library-b.json');
    const resourceB = rs.createResource(uriB);
    const libraryB = createInstanceOf(libraryClass);
    // featuredBookRef's declared type is Book; the actual target is an AudioBook.
    libraryB.eSet(featuredBookRef, audioBook);
    resourceB.getContents().add(libraryB);
    await resourceB.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uriB)));
    expect(raw.$roots[0].featuredBook.$eClass).toEqual({ namespace: 'lib', name: 'AudioBook' });

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loadedB = await freshSet.getResource(uriB, true);
    const proxy = loadedB!.getContents().get(0).eGet(featuredBookRef) as EObject;
    // The proxy already has the target's class.
    expect(proxy.eClass()).toBe(audioBookClass);

    const resolved = await freshSet.resolve(proxy);
    expect(resolved.eClass()).toBe(audioBookClass);
    expect(resolved.eGet(narratorAttr)).toBe('Simon Vance');
  });

  it('round-trips a many-valued non-containment reference as an array of $ref objects', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, titleAttr } = buildSampleMetamodel();
    const { EReferenceImpl } = await import('@typemf/core');
    const relatedRef = new EReferenceImpl();
    relatedRef.setName('relatedBooks');
    relatedRef.setEType(bookClass);
    relatedRef.setContainment(false);
    relatedRef.setUpperBound(-1);
    relatedRef.setFeatureID(2);
    relatedRef.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(relatedRef);

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const uri = URI.parse('mem:library-a.json');
    const resource = rs.createResource(uri);

    const library = createInstanceOf(libraryClass);
    const book1 = createInstanceOf(bookClass);
    book1.eSet(titleAttr, 'Dune');
    const book2 = createInstanceOf(bookClass);
    book2.eSet(titleAttr, 'Foundation');
    const books = library.eGet(booksRef) as { add(v: EObject): void };
    books.add(book1);
    books.add(book2);
    (library.eGet(relatedRef) as { add(v: EObject): void }).add(book1);
    (library.eGet(relatedRef) as { add(v: EObject): void }).add(book2);
    resource.getContents().add(library);

    await resource.save();
    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = await freshSet.getResource(uri, true);
    const reloadedLibrary = reloaded!.getContents().get(0);
    const reloadedRelated = [...(reloadedLibrary.eGet(relatedRef) as Iterable<EObject>)];
    const reloadedBooks = [...(reloadedLibrary.eGet(booksRef) as Iterable<EObject>)];
    expect(reloadedRelated).toEqual(reloadedBooks);
  });

  it('keeps duplicates in a unique attribute and a reference list, as EMF does', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef, titleAttr } = buildSampleMetamodel();
    const { EReferenceImpl } = await import('@typemf/core');
    const tagsAttr = new EAttributeImpl();
    tagsAttr.setName('tags');
    tagsAttr.setEType(titleAttr.getEType());
    tagsAttr.setUpperBound(-1);
    tagsAttr.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(tagsAttr);
    const favouritesRef = new EReferenceImpl();
    favouritesRef.setName('favourites');
    favouritesRef.setEType(bookClass);
    favouritesRef.setUpperBound(-1);
    favouritesRef.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(favouritesRef);

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const uri = URI.parse('mem:duplicates.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as EList<EObject>).add(book);
    const tags = library.eGet(tagsAttr) as EList<string>;
    tags.add('a');
    tags.addUnique('a');
    const favourites = library.eGet(favouritesRef) as EList<EObject>;
    favourites.add(book);
    favourites.addUnique(book);
    resource.getContents().add(library);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].tags).toEqual(['a', 'a']);
    expect(raw.$roots[0].favourites).toHaveLength(2);

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloaded = (await freshSet.getResource(uri, true))!;
    const reloadedLibrary = reloaded.getContents().get(0);
    const reloadedBook = (reloadedLibrary.eGet(booksRef) as EList<EObject>).get(0);
    expect((reloadedLibrary.eGet(tagsAttr) as EList<string>).toArray()).toEqual(['a', 'a']);
    const reloadedFavourites = (reloadedLibrary.eGet(favouritesRef) as EList<EObject>).toArray();
    expect(reloadedFavourites.map((f) => f === reloadedBook)).toEqual([true, true]);
  });

  it('loads a many-to-many link written at both ends once on each end', async () => {
    const { libraryPackage, libraryClass, bookClass, booksRef } = buildSampleMetamodel();
    const { EReferenceImpl } = await import('@typemf/core');
    const favouritesRef = new EReferenceImpl();
    favouritesRef.setName('favourites');
    favouritesRef.setEType(bookClass);
    favouritesRef.setUpperBound(-1);
    favouritesRef.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(favouritesRef);
    const readersRef = new EReferenceImpl();
    readersRef.setName('readers');
    readersRef.setEType(libraryClass);
    readersRef.setUpperBound(-1);
    readersRef.setEContainingClass(bookClass);
    bookClass.getEStructuralFeatures().add(readersRef);
    favouritesRef.setEOpposite(readersRef);
    readersRef.setEOpposite(favouritesRef);

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const uri = URI.parse('mem:both-ends.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    (library.eGet(booksRef) as EList<EObject>).add(book);
    (library.eGet(favouritesRef) as EList<EObject>).add(book);
    resource.getContents().add(library);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].favourites).toHaveLength(1);
    expect(raw.$roots[0].books[0].readers).toHaveLength(1);

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const reloadedLibrary = (await freshSet.getResource(uri, true))!.getContents().get(0);
    const reloadedBook = (reloadedLibrary.eGet(booksRef) as EList<EObject>).get(0);
    expect((reloadedLibrary.eGet(favouritesRef) as EList<EObject>).size()).toBe(1);
    expect((reloadedBook.eGet(readersRef) as EList<EObject>).size()).toBe(1);
  });

  it('keeps the order of a two-way reference list written after its other end', async () => {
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
    const [libraryClass, bookClass, writerClass] = [cls('Library'), cls('Book'), cls('Writer')];
    const { EReferenceImpl } = await import('@typemf/core');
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
    // Books come before writers in the document, so each book's authors are read first.
    const booksRef = ref(libraryClass, 'books', bookClass, true);
    const writersRef = ref(libraryClass, 'writers', writerClass, true);
    const authorsRef = ref(bookClass, 'authors', writerClass);
    const writesRef = ref(writerClass, 'writes', bookClass);
    authorsRef.setEOpposite(writesRef);
    writesRef.setEOpposite(authorsRef);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:writers.json');
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    const [b0, b1, writer] = [createInstanceOf(bookClass), createInstanceOf(bookClass), createInstanceOf(writerClass)];
    (library.eGet(booksRef) as EList<EObject>).addAll([b0, b1]);
    (library.eGet(writersRef) as EList<EObject>).add(writer);
    (writer.eGet(writesRef) as EList<EObject>).addAll([b1, b0]);
    resource.getContents().add(library);
    await resource.save();

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(pkg);
    const reloaded = (await freshSet.getResource(uri, true))!.getContents().get(0);
    const reloadedBooks = (reloaded.eGet(booksRef) as EList<EObject>).toArray();
    const reloadedWriter = (reloaded.eGet(writersRef) as EList<EObject>).get(0);
    const writes = (reloadedWriter.eGet(writesRef) as EList<EObject>).toArray();
    expect(writes.map((b) => reloadedBooks.indexOf(b))).toEqual([1, 0]);
  });

  it('writes a proxy into the document itself as ./a:b.json#… when the file name has a colon, so it is not read as a scheme', async () => {
    const { libraryPackage, libraryClass, bookClass, featuredBookRef } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const uri = URI.parse('mem:/m/a:b.json');
    const target = 'mem:/m/a:b.json#/0/books/9';
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(libraryPackage);
    const resource = rs.createResource(uri);
    const library = createInstanceOf(libraryClass);
    library.eSet(featuredBookRef, createProxy(bookClass, URI.parse(target)));
    resource.getContents().add(library);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].featuredBook.$ref).toBe('./a:b.json#/0/books/9');

    const freshSet = newResourceSet(converter);
    freshSet.getPackageRegistry().register(libraryPackage);
    const loaded = (await freshSet.getResource(uri, true))!;
    const featured = loaded.getContents().get(0).eGet(featuredBookRef) as EObject;
    expect(getProxyURI(featured)?.toString()).toBe(target);
  });

  it('keeps the file name of a proxy into the document itself, so it stays a proxy', async () => {
    const { libraryPackage, libraryClass, bookClass, featuredBookRef } = buildSampleMetamodel();
    const converter = new InMemoryUriConverter();
    const refOf = async (uri: URI) =>
      JSON.parse(new TextDecoder().decode(await converter.readBinary(uri))).$roots[0].featuredBook.$ref;

    for (const target of ['mem:/m/self.json#/0/books/9', 'mem:/m/self.json']) {
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:/m/self.json');
      const resource = rs.createResource(uri);
      const library = createInstanceOf(libraryClass);
      library.eSet(featuredBookRef, createProxy(bookClass, URI.parse(target)));
      resource.getContents().add(library);
      await resource.save();

      expect(await refOf(uri), target).toBe(target.replace('mem:/m/', ''));

      const freshSet = newResourceSet(converter);
      freshSet.getPackageRegistry().register(libraryPackage);
      const loaded = (await freshSet.getResource(uri, true))!;
      expect(loaded.getErrors()).toEqual([]);
      const featured = loaded.getContents().get(0).eGet(featuredBookRef) as EObject;
      expect(getProxyURI(featured)?.toString()).toBe(target);
    }
  });

  describe('diagnostics instead of silent data loss or an aborted load', () => {
    it('an unknown key is recorded as a warning, and the rest of the object still loads', async () => {
      const { libraryPackage, bookClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:unknown-key.json');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          JSON.stringify({
            $namespaces: { lib: 'https://typemf.dev/samples/library' },
            $roots: [{ $eClass: { namespace: 'lib', name: 'Book' }, title: 'Dune', publisher: 'Ace' }],
          })
        )
      );

      const resource = rs.createResource(uri);
      await resource.load();

      const book = resource.getContents().get(0);
      expect(book.eClass()).toBe(bookClass);
      expect(book.eGet(titleAttr)).toBe('Dune');
      expect(resource.getWarnings()).toHaveLength(1);
      expect(resource.getWarnings()[0]!.message).toContain("Unknown key 'publisher'");
    });

    it('an unresolved reference is recorded as an error, left unset, and the rest of the document still loads', async () => {
      const { libraryPackage, libraryClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:unresolved-ref.json');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          JSON.stringify({
            $namespaces: { lib: 'https://typemf.dev/samples/library' },
            $roots: [
              {
                $eClass: { namespace: 'lib', name: 'Library' },
                books: [{ $eClass: { namespace: 'lib', name: 'Book' }, title: 'Dune' }],
                featuredBook: { $ref: '#does-not-exist' },
              },
            ],
          })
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
      expect(resource.getErrors()[0]!.message).toContain("Unresolved reference '#does-not-exist'");
    });

    it('a same-document reference through an attribute is recorded as an error, and the rest of the document still loads', async () => {
      const { libraryPackage, libraryClass, titleAttr } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:ref-through-attribute.json');
      await converter.writeBinary(
        uri,
        new TextEncoder().encode(
          JSON.stringify({
            $namespaces: { lib: 'https://typemf.dev/samples/library' },
            $roots: [
              {
                $eClass: { namespace: 'lib', name: 'Library' },
                books: [{ $eClass: { namespace: 'lib', name: 'Book' }, title: 'Dune' }],
                featuredBook: { $ref: '#/0/books/0/title' },
              },
            ],
          })
        )
      );

      const resource = rs.createResource(uri);
      await resource.load();

      const library = resource.getContents().get(0);
      const books = [...(library.eGet(libraryClass.getEStructuralFeature('books')!) as Iterable<EObject>)];
      expect(books[0]!.eGet(titleAttr)).toBe('Dune');
      expect(library.eIsSet(libraryClass.getEStructuralFeature('featuredBook')!)).toBe(false);
      expect(resource.getErrors()).toHaveLength(1);
      expect(resource.getErrors()[0]!.message).toContain("Unresolved reference '#/0/books/0/title'");
      expect(resource.getErrors()[0]!.message).toContain('is not a reference');
    });

    it('invalid JSON is recorded as an error instead of throwing, and loads no roots', async () => {
      const { libraryPackage } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:invalid.json');
      await converter.writeBinary(uri, new TextEncoder().encode('{ not valid json'));

      const resource = rs.createResource(uri);
      await resource.load();

      expect(resource.getContents().toArray()).toEqual([]);
      expect(resource.getErrors()).toHaveLength(1);
      expect(resource.getErrors()[0]!.message).toContain('is not valid JSON');
    });

    it("a document with no '$roots' array is recorded as an error instead of throwing a TypeError", async () => {
      const { libraryPackage } = buildSampleMetamodel();
      const converter = new InMemoryUriConverter();
      const rs = newResourceSet(converter);
      rs.getPackageRegistry().register(libraryPackage);
      const uri = URI.parse('mem:no-roots.json');
      await converter.writeBinary(uri, new TextEncoder().encode(JSON.stringify({ oops: true })));

      const resource = rs.createResource(uri);
      await resource.load();

      expect(resource.getContents().toArray()).toEqual([]);
      expect(resource.getErrors()).toHaveLength(1);
      expect(resource.getErrors()[0]!.message).toContain("missing or malformed '$roots'");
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
    const label = new EAttributeImpl();
    label.setName('label');
    label.setEType(ecore.getEString());
    label.setDefaultValueLiteral('none');
    counter.getEStructuralFeatures().add(label);
    const ratio = new EAttributeImpl();
    ratio.setName('ratio');
    ratio.setEType(ecore.getEDouble());
    counter.getEStructuralFeatures().add(ratio);
    const pkg = new EPackageImpl();
    pkg.setName('counters');
    pkg.setNsURI('https://typemf.dev/samples/counters');
    pkg.setNsPrefix('cnt');
    pkg.getEClassifiers().add(counter);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    return { pkg, counter, count, label, ratio };
  }

  it('round-trips an ELong beyond the range of a JavaScript number exactly', async () => {
    const { pkg, counter, count } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:counter.json');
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

  it('writes neither a default value nor an attribute set without a value, as EMF (#51)', async () => {
    const { pkg, counter, count, label } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:defaults.json');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(counter);
    obj.eSet(count, 0n);
    // label has a default its type lacks, so eSet(undefined) holds "set, no value", as EMF's NIL.
    obj.eSet(label, undefined);
    expect(obj.eIsSet(label)).toBe(true);
    resource.getContents().add(obj);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(Object.keys(raw.$roots[0])).toEqual(['$eClass']);
    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = (await fresh.getResource(uri, true))!.getContents().get(0);
    expect(loaded.eGet(count)).toBe(0n);
    expect(loaded.eIsSet(label)).toBe(false);
    expect(loaded.eGet(label)).toBe('none');
  });

  it('round-trips -0 of an EDouble, which JSON.stringify would write as 0 (#51)', async () => {
    const { pkg, counter, ratio } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:minus-zero.json');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(counter);
    obj.eSet(ratio, -0);
    resource.getContents().add(obj);
    await resource.save();

    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = (await fresh.getResource(uri, true))!.getContents().get(0);
    expect(loaded.eIsSet(ratio)).toBe(true);
    expect(Object.is(loaded.eGet(ratio), -0)).toBe(true);
  });

  it('records an invalid value as an error, leaves the feature unset and loads the rest', async () => {
    const { pkg, counter, count } = counterPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:invalid.json');
    await converter.writeBinary(
      uri,
      new TextEncoder().encode(
        JSON.stringify({
          $namespaces: { cnt: 'https://typemf.dev/samples/counters' },
          $roots: [{ $eClass: { namespace: 'cnt', name: 'Counter' }, count: 'twelve' }],
        })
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

  /** A package with a character, a character list and a date attribute (#110). */
  function charPackage() {
    const ecore = EcorePackageImpl.eINSTANCE;
    const sign = new EClassImpl();
    sign.setName('Sign');
    const attr = (name: string, type: EDataType, many = false) => {
      const a = new EAttributeImpl();
      a.setName(name);
      a.setEType(type);
      if (many) a.setUpperBound(-1);
      sign.getEStructuralFeatures().add(a);
      return a;
    };
    const pkg = new EPackageImpl();
    pkg.setName('signs');
    pkg.setNsURI('https://typemf.dev/samples/signs');
    pkg.setNsPrefix('sg');
    const ch = new EDataTypeImpl();
    ch.setName('Ch');
    ch.setInstanceClassName('char');
    pkg.getEClassifiers().add(ch);
    pkg.getEClassifiers().add(sign);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    return {
      pkg,
      sign,
      c: attr('c', ecore.getEChar()),
      own: attr('own', ch),
      chars: attr('chars', ecore.getECharacterObject(), true),
      when: attr('when', ecore.getEDate()),
    };
  }

  it('writes a character as its code, as XMI, and reads it back (#110)', async () => {
    const { pkg, sign, c, own, chars } = charPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:chars.json');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(sign);
    obj.eSet(c, '5');
    obj.eSet(own, 'A');
    (obj.eGet(chars) as EList<unknown>).addAll(['5', 'x']);
    resource.getContents().add(obj);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].c).toBe('53');
    expect(raw.$roots[0].own).toBe('65');
    expect(raw.$roots[0].chars).toEqual(['53', '120']);
    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = (await fresh.getResource(uri, true))!.getContents().get(0);
    expect(loaded.eGet(c)).toBe('5');
    expect(loaded.eGet(own)).toBe('A');
    expect([...(loaded.eGet(chars) as EList<unknown>)]).toEqual(['5', 'x']);
  });

  it('encodes a character for the wire format of the Instance Editor as its code (#110)', () => {
    const { c } = charPackage();
    expect(encodeAttributeValue('5', c)).toBe('53');
    expect(decodeAttributeValue(encodeAttributeValue('5', c), c)).toBe('5');
  });

  it("writes a date as ISO 8601 and reads it and EMF's form back exactly (#110)", async () => {
    const { pkg, sign, when } = charPackage();
    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:dates.json');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(sign);
    const date = new Date(Date.UTC(2026, 0, 1, 23, 0, 0, 5));
    obj.eSet(when, date);
    resource.getContents().add(obj);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(raw.$roots[0].when).toBe('2026-01-01T23:00:00.005Z');
    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = (await fresh.getResource(uri, true))!.getContents().get(0);
    expect((loaded.eGet(when) as Date).getTime()).toBe(date.getTime());
    expect((decodeAttributeValue('2026-01-02T00:00:00.005+0100', when) as Date).getTime()).toBe(date.getTime());
  });

  it('leaves out attributes of a data type that is not serializable, as XMI and EMF do, and reads them', async () => {
    const pkg = new EPackageImpl();
    pkg.setName('text');
    pkg.setNsURI('https://typemf.dev/samples/text');
    pkg.setNsPrefix('text');
    const text = new EDataTypeImpl();
    text.setName('Text');
    text.setInstanceClassName('java.lang.String');
    text.setSerializable(false);
    pkg.getEClassifiers().add(text);
    const thing = new EClassImpl();
    thing.setName('Thing');
    pkg.getEClassifiers().add(thing);
    const attr = (name: string, type: EDataType, many = false) => {
      const a = new EAttributeImpl();
      a.setName(name);
      a.setEType(type);
      if (many) a.setUpperBound(-1);
      thing.getEStructuralFeatures().add(a);
      return a;
    };
    const t = attr('t', text);
    const ts = attr('ts', text, true);
    const name = attr('name', EcorePackageImpl.eINSTANCE.getEString());
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    const converter = new InMemoryUriConverter();
    const rs = newResourceSet(converter);
    rs.getPackageRegistry().register(pkg);
    const uri = URI.parse('mem:thing.json');
    const resource = rs.createResource(uri);
    const obj = createInstanceOf(thing);
    obj.eSet(t, 'hello');
    (obj.eGet(ts) as EList<unknown>).addAll(['a', 'b']);
    obj.eSet(name, 'n');
    resource.getContents().add(obj);
    await resource.save();

    const raw = JSON.parse(new TextDecoder().decode(await converter.readBinary(uri)));
    expect(Object.keys(raw.$roots[0])).toEqual(['$eClass', 'name']);

    const written = {
      $namespaces: { text: 'https://typemf.dev/samples/text' },
      $roots: [{ $eClass: { namespace: 'text', name: 'Thing' }, t: 'hello', ts: ['a', 'b'] }],
    };
    const loadUri = URI.parse('mem:written.json');
    await converter.writeBinary(loadUri, new TextEncoder().encode(JSON.stringify(written)));
    const fresh = newResourceSet(converter);
    fresh.getPackageRegistry().register(pkg);
    const loaded = (await fresh.getResource(loadUri, true))!.getContents().get(0);
    expect(loaded.eGet(t)).toBe('hello');
    expect([...(loaded.eGet(ts) as EList<unknown>)]).toEqual(['a', 'b']);
  });

  it('reads back a date after the year 9999, which ISO 8601 writes with a sign (#110)', () => {
    const { when } = charPackage();
    const date = new Date(Date.UTC(10000, 0, 1));
    const encoded = encodeAttributeValue(date, when);
    expect(encoded).toBe('+010000-01-01T00:00:00.000Z');
    expect((decodeAttributeValue(encoded, when) as Date).getTime()).toBe(date.getTime());
  });
});

describe('blank documents', () => {
  it.each([
    ['an empty file', ''],
    ['whitespace only', ' \n\t\r\n'],
    ['a byte order mark only', '\uFEFF'],
  ])('loads %s as a document without roots and without errors', async (_name, text) => {
    const converter = new InMemoryUriConverter();
    const uri = URI.parse('mem:blank.json');
    await converter.writeBinary(uri, new TextEncoder().encode(text));
    const resource = await newResourceSet(converter).getResource(uri, true);

    expect(resource!.isLoaded()).toBe(true);
    expect(resource!.getContents().isEmpty()).toBe(true);
    expect(resource!.getErrors()).toEqual([]);
  });
});
