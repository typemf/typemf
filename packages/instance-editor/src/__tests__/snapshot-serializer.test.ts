import {
  assignFreshIds,
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClass,
  EcorePackageImpl,
  EClassImpl,
  EDataTypeImpl,
  EEnumImpl,
  EEnumLiteralImpl,
  EGenericTypeImpl,
  EcoreFactoryImpl,
  EList,
  EObject,
  EPackageImpl,
  EReference,
  EReferenceImpl,
  ETypeParameterImpl,
  getProxyURI,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { ObjectIdMap } from '../object-id-map.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';
import { snapshotObject } from '../snapshot-object.js';
import { HOST_SCHEME, registerHostProtocol, resolveHostObject, uriForId } from '../snapshot-serializer.js';

void EcorePackageImpl.eINSTANCE;

function buildFixture() {
  const eString = new EDataTypeImpl();
  eString.setName('EString');

  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const titleAttr = new EAttributeImpl();
  titleAttr.setName('title');
  titleAttr.setEType(eString);
  titleAttr.setFeatureID(0);
  bookClass.getEStructuralFeatures().add(titleAttr);

  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const booksRef = new EReferenceImpl();
  booksRef.setName('books');
  booksRef.setEType(bookClass);
  booksRef.setContainment(true);
  booksRef.setUpperBound(-1);
  booksRef.setFeatureID(0);
  libraryClass.getEStructuralFeatures().add(booksRef);

  const pkg = new EPackageImpl();
  pkg.setName('library');
  pkg.setNsURI('https://example.com/library');
  pkg.getEClassifiers().add(bookClass);
  pkg.getEClassifiers().add(libraryClass);
  bookClass.setEPackage(pkg);
  libraryClass.setEPackage(pkg);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  return { bookClass, libraryClass, titleAttr, booksRef };
}

/** Serves the registered bytes for each id. */
class FakeHostUriConverter implements UriConverter {
  private readonly bytesById = new Map<string, Uint8Array>();

  set(id: string, bytes: Uint8Array): void {
    this.bytesById.set(id, bytes);
  }

  canHandle(uri: URI): boolean {
    return uri.getScheme() === HOST_SCHEME;
  }

  async readBinary(uri: URI): Promise<Uint8Array> {
    const id = uri.getPath().replace(/^\//, '');
    const bytes = this.bytesById.get(id);
    if (!bytes) throw new Error(`FakeHostUriConverter has nothing registered for id '${id}'.`);
    return bytes;
  }

  async writeBinary(): Promise<void> {
    throw new Error('not supported');
  }

  async exists(uri: URI): Promise<boolean> {
    return this.bytesById.has(uri.getPath().replace(/^\//, ''));
  }
}

function encodeSnapshot(snapshot: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(snapshot));
}

describe('SnapshotSerializer', () => {
  it('resolves a proxy into a reconstructed object with decoded attributes', async () => {
    const { bookClass, titleAttr } = buildFixture();
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(book), encodeSnapshot(snapshotObject(book, hostIds)));
    converter.set(hostIds.idFor(bookClass), encodeSnapshot(snapshotObject(bookClass, hostIds)));
    // The features of a metaclass are resolved eagerly, so titleAttr must be available.
    converter.set(hostIds.idFor(titleAttr), encodeSnapshot(snapshotObject(titleAttr, hostIds)));
    // EClass has a well-known id and is never fetched; otherwise EClass.eClass() === EClass would recurse forever.

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(book)), true);
    const reconstructed = resource!.getContents().get(0);

    expect(reconstructed.eClass().getName()).toBe('Book');
    const reconstructedTitleFeature = reconstructed.eClass().getEStructuralFeature('title')!;
    expect(reconstructed.eGet(reconstructedTitleFeature)).toBe('Dune');
  });

  it('leaves an unset attribute unset and one set without a value set, as on the host (#51)', async () => {
    const { bookClass, titleAttr } = buildFixture();
    const labelAttr = new EAttributeImpl();
    labelAttr.setName('label');
    labelAttr.setEType(EcorePackageImpl.eINSTANCE.getEString());
    labelAttr.setDefaultValueLiteral('none');
    labelAttr.setFeatureID(1);
    bookClass.getEStructuralFeatures().add(labelAttr);
    const book = createInstanceOf(bookClass);
    // label has a default its type lacks, so eSet(undefined) holds "set, no value", as EMF's NIL.
    book.eSet(labelAttr, undefined);
    expect(book.eIsSet(labelAttr)).toBe(true);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    for (const obj of [book, bookClass, titleAttr, labelAttr]) {
      converter.set(hostIds.idFor(obj), encodeSnapshot(snapshotObject(obj, hostIds)));
    }
    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(book)), true);
    const reconstructed = resource!.getContents().get(0);
    const title = reconstructed.eClass().getEStructuralFeature('title')!;
    const label = reconstructed.eClass().getEStructuralFeature('label')!;
    expect(reconstructed.eIsSet(title)).toBe(false);
    expect(reconstructed.eGet(title)).toBeUndefined();
    expect(reconstructed.eIsSet(label)).toBe(true);
    expect(reconstructed.eGet(label)).toBeUndefined();
  });

  it('reconstructs references as unresolved proxies', async () => {
    const { bookClass, libraryClass, titleAttr, booksRef } = buildFixture();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(v: unknown): void }).add(book);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    // book is not registered, since it is never fetched.
    converter.set(hostIds.idFor(library), encodeSnapshot(snapshotObject(library, hostIds)));
    converter.set(hostIds.idFor(libraryClass), encodeSnapshot(snapshotObject(libraryClass, hostIds)));
    // The features of metaclasses and their eTypes are resolved eagerly.
    converter.set(hostIds.idFor(booksRef), encodeSnapshot(snapshotObject(booksRef, hostIds)));
    converter.set(hostIds.idFor(bookClass), encodeSnapshot(snapshotObject(bookClass, hostIds)));
    converter.set(hostIds.idFor(titleAttr), encodeSnapshot(snapshotObject(titleAttr, hostIds)));

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(library)), true);
    const reconstructedLibrary = resource!.getContents().get(0);
    const reconstructedBooksFeature = reconstructedLibrary.eClass().getEStructuralFeature('books')!;
    const books = reconstructedLibrary.eGet(reconstructedBooksFeature) as Iterable<{ eIsProxy(): boolean }>;
    const [firstBook] = [...books];

    expect(firstBook!.eIsProxy()).toBe(true); // never fetched - still a proxy, exactly as designed
  });

  it('rebuilds the references and contents of an annotation, which are typed EObject (#87)', async () => {
    const { bookClass } = buildFixture();
    const annotation = EcoreFactoryImpl.eINSTANCE.createEAnnotation();
    bookClass.getEAnnotations().add(annotation);
    annotation.getReferences().add(bookClass);
    const child = EcoreFactoryImpl.eINSTANCE.createEAnnotation();
    annotation.getContents().add(child);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(annotation), encodeSnapshot(snapshotObject(annotation, hostIds)));

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(annotation)), true);
    const rebuilt = resource!.getContents().get(0);
    const urisOf = (feature: EReference) =>
      (rebuilt.eGet(feature) as EList<EObject>).map((o) => getProxyURI(o)?.toString());

    expect(urisOf(EcorePackageImpl.eINSTANCE.getEAnnotation_References())).toEqual([
      uriForId(hostIds.idFor(bookClass)).toString(),
    ]);
    expect(urisOf(EcorePackageImpl.eINSTANCE.getEAnnotation_Contents())).toEqual([
      uriForId(hostIds.idFor(child)).toString(),
    ]);
  });

  it('rebuilds duplicates the host keeps in a unique attribute and a reference list', async () => {
    const { bookClass, libraryClass, titleAttr, booksRef } = buildFixture();
    const tagsAttr = new EAttributeImpl();
    tagsAttr.setName('tags');
    tagsAttr.setEType(titleAttr.getEType());
    tagsAttr.setUpperBound(-1);
    tagsAttr.setFeatureID(1);
    libraryClass.getEStructuralFeatures().add(tagsAttr);
    const relatedRef = new EReferenceImpl();
    relatedRef.setName('related');
    relatedRef.setEType(libraryClass);
    relatedRef.setUpperBound(-1);
    relatedRef.setFeatureID(2);
    libraryClass.getEStructuralFeatures().add(relatedRef);
    const library = createInstanceOf(libraryClass);
    const tags = library.eGet(tagsAttr) as EList<string>;
    tags.add('a');
    tags.addUnique('a');
    // The library itself is already reconstructed when its references are, so both entries
    // resolve to the same object rather than to two proxies.
    const related = library.eGet(relatedRef) as EList<EObject>;
    related.add(library);
    related.addUnique(library);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    for (const obj of [library, libraryClass, booksRef, tagsAttr, relatedRef, bookClass, titleAttr]) {
      converter.set(hostIds.idFor(obj), encodeSnapshot(snapshotObject(obj, hostIds)));
    }
    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(library)), true);
    const reconstructed = resource!.getContents().get(0);
    const feature = (name: string) => reconstructed.eClass().getEStructuralFeature(name)!;

    expect((reconstructed.eGet(feature('tags')) as EList<string>).toArray()).toEqual(['a', 'a']);
    const reconstructedRelated = (reconstructed.eGet(feature('related')) as EList<EObject>).toArray();
    expect(reconstructedRelated.map((r) => r === reconstructed)).toEqual([true, true]);
  });

  it('resolves a metamodel whose class contains features of its own type', async () => {
    // "Feature contains child Features": resolving the feature's eType reaches the class being reconstructed.
    const featureClass = new EClassImpl();
    featureClass.setName('Feature');
    const childrenRef = new EReferenceImpl();
    childrenRef.setName('children');
    childrenRef.setEType(featureClass); // self-referential
    childrenRef.setContainment(true);
    childrenRef.setUpperBound(-1);
    childrenRef.setFeatureID(0);
    featureClass.getEStructuralFeatures().add(childrenRef);

    const pkg = new EPackageImpl();
    pkg.setName('variability');
    pkg.setNsURI('https://example.com/variability');
    pkg.getEClassifiers().add(featureClass);
    featureClass.setEPackage(pkg);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(featureClass), encodeSnapshot(snapshotObject(featureClass, hostIds)));
    converter.set(hostIds.idFor(childrenRef), encodeSnapshot(snapshotObject(childrenRef, hostIds)));

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(featureClass)), true);
    const reconstructedFeatureClass = resource?.getContents().get(0) as EClass;

    expect(reconstructedFeatureClass.getName()).toBe('Feature');
    const reconstructedChildren = reconstructedFeatureClass.getEStructuralFeature('children')!;
    // The eType is the object being reconstructed, not a copy or a proxy.
    expect(reconstructedChildren.getEType()).toBe(reconstructedFeatureClass);
  });

  it("reconstructs each feature's featureID", async () => {
    // DynamicEObjectImpl stores values by featureID, so the reconstructed features need the host's ids.
    const titleClass = new EClassImpl();
    titleClass.setName('Book');
    const eString = new EDataTypeImpl();
    eString.setName('EString');
    const titleAttr = new EAttributeImpl();
    titleAttr.setName('title');
    titleAttr.setEType(eString);
    titleAttr.setFeatureID(3); // a real, specific (not 0, not sequential-by-luck) id
    const authorAttr = new EAttributeImpl();
    authorAttr.setName('author');
    authorAttr.setEType(eString);
    authorAttr.setFeatureID(7);
    titleClass.getEStructuralFeatures().add(titleAttr);
    titleClass.getEStructuralFeatures().add(authorAttr);
    const pkg = new EPackageImpl();
    pkg.setName('library4');
    pkg.setNsURI('https://example.com/library4');
    pkg.getEClassifiers().addAll([titleClass, eString]);
    titleClass.setEPackage(pkg);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(titleAttr), encodeSnapshot(snapshotObject(titleAttr, hostIds)));
    converter.set(hostIds.idFor(authorAttr), encodeSnapshot(snapshotObject(authorAttr, hostIds)));

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const titleResource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(titleAttr)), true);
    const reconstructedTitle = titleResource!.getContents().get(0);
    const authorResource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(authorAttr)), true);
    const reconstructedAuthor = authorResource!.getContents().get(0);

    expect((reconstructedTitle as unknown as { getFeatureID(): number }).getFeatureID()).toBe(3);
    expect((reconstructedAuthor as unknown as { getFeatureID(): number }).getFeatureID()).toBe(7);
  });

  it("resolves an enum attribute's eType together with its literals", async () => {
    // A dynamic class with an enum attribute of four literals.
    const variabilityType = new EEnumImpl();
    variabilityType.setName('VariabilityType');
    const literalNames = ['mandatory', 'optional', 'alternative', 'or'];
    literalNames.forEach((name, i) => {
      const literal = new EEnumLiteralImpl();
      literal.setName(name);
      literal.setLiteral(name);
      literal.setValue(i);
      variabilityType.getELiterals().add(literal);
    });

    const groupClass = new EClassImpl();
    groupClass.setName('Group');
    const typeAttr = new EAttributeImpl();
    typeAttr.setName('type');
    typeAttr.setEType(variabilityType);
    typeAttr.setFeatureID(0);
    groupClass.getEStructuralFeatures().add(typeAttr);

    const pkg = new EPackageImpl();
    pkg.setName('variability');
    pkg.setNsURI('https://example.com/variability');
    pkg.getEClassifiers().addAll([groupClass, variabilityType]);
    groupClass.setEPackage(pkg);
    variabilityType.setEPackage(pkg);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    const group = createInstanceOf(groupClass);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(group), encodeSnapshot(snapshotObject(group, hostIds)));
    converter.set(hostIds.idFor(groupClass), encodeSnapshot(snapshotObject(groupClass, hostIds)));
    converter.set(hostIds.idFor(typeAttr), encodeSnapshot(snapshotObject(typeAttr, hostIds)));
    converter.set(hostIds.idFor(variabilityType), encodeSnapshot(snapshotObject(variabilityType, hostIds)));
    for (const literal of variabilityType.getELiterals()) {
      converter.set(hostIds.idFor(literal), encodeSnapshot(snapshotObject(literal, hostIds)));
    }

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(group)), true);
    const reconstructedGroup = resource!.getContents().get(0);
    const reconstructedTypeFeature = reconstructedGroup.eClass().getEStructuralFeature('type')!;
    const reconstructedEnum = reconstructedTypeFeature.getEType() as unknown as {
      eIsProxy(): boolean;
      getELiterals(): Iterable<unknown>;
    };

    expect(reconstructedEnum.eIsProxy()).toBe(false);

    const literals = [...reconstructedEnum.getELiterals()] as Array<{
      eIsProxy(): boolean;
      getName(): string;
      getLiteral(): string;
    }>;
    expect(literals).toHaveLength(4);
    for (const literal of literals) {
      expect(literal.eIsProxy()).toBe(false);
    }
    expect(literals.map((l) => l.getName())).toEqual(literalNames);
    expect(literals.map((l) => l.getLiteral())).toEqual(literalNames);
  });

  // Regression test for a bug the automatic opposite maintenance exposed: the root here is an EPackage, which
  // isn't eager (needsEagerOwnFeatures), so its classifiers are reconstructed as unresolved
  // proxies - a bug ("eInverseAdd calls eGet on the proxy") threw on the second add, and
  // SnapshotSerializer's trySet() silently swallowed it, so only the first classifier ever made
  // it into the list. This is the host-side proof that opening a .ecore file with more than one
  // classifier shows all of them, not just the first.
  it('resolves the type of a feature with a generic type (#28)', async () => {
    const pkg = new EPackageImpl();
    pkg.setName('boxes');
    pkg.setNsURI('https://example.com/boxes');
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    const eClass = (name: string) => {
      const c = new EClassImpl();
      c.setName(name);
      pkg.getEClassifiers().add(c);
      return c;
    };
    const genericType = (init: (g: EGenericTypeImpl) => void) => {
      const g = new EGenericTypeImpl();
      init(g);
      return g;
    };
    const item = eClass('Item');
    const box = eClass('Box');
    const t = new ETypeParameterImpl();
    t.setName('T');
    t.getEBounds().add(genericType((g) => g.setEClassifier(item)));
    box.getETypeParameters().add(t);
    const content = new EReferenceImpl();
    content.setName('content');
    content.setEGenericType(genericType((g) => g.setETypeParameter(t)));
    box.getEStructuralFeatures().add(content);
    const holder = eClass('Holder');
    const boxes = new EReferenceImpl();
    boxes.setName('boxes');
    boxes.setEGenericType(
      genericType((g) => {
        g.setEClassifier(box);
        g.getETypeArguments().add(genericType((a) => a.setEClassifier(item)));
      })
    );
    holder.getEStructuralFeatures().add(boxes);
    assignFreshIds(pkg);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    for (const obj of [pkg, ...pkg.eAllContents()])
      converter.set(hostIds.idFor(obj), encodeSnapshot(snapshotObject(obj, hostIds)));
    const webviewResourceSet = new ResourceSetImpl();
    webviewResourceSet.getUriConverterRegistry().register(converter);
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());

    const ecore = EcorePackageImpl.eINSTANCE;
    const copy = (await resolveHostObject(webviewResourceSet, ecore.getEClass(), hostIds.idFor(holder))) as EClass;

    const boxCopy = copy.getEStructuralFeature('boxes')!.getEType() as EClass;
    expect(boxCopy.eIsProxy()).toBe(false);
    expect(boxCopy.getName()).toBe('Box');
    expect(boxCopy.getEStructuralFeature('content')!.getEType()!.getName()).toBe('Item');
  });

  it('reconstructs every classifier of an EPackage, not just the first', async () => {
    const ecoreFactory = new EcoreFactoryImpl();
    const pkg = ecoreFactory.createEPackage();
    pkg.setName('mapping');
    const mappingModel = ecoreFactory.createEClass();
    mappingModel.setName('MappingModel');
    const mapping = ecoreFactory.createEClass();
    mapping.setName('Mapping');
    pkg.getEClassifiers().add(mappingModel);
    pkg.getEClassifiers().add(mapping);

    const hostIds = new ObjectIdMap();
    const converter = new FakeHostUriConverter();
    converter.set(hostIds.idFor(pkg), encodeSnapshot(snapshotObject(pkg, hostIds)));
    // mappingModel and mapping are never registered - they stay unresolved proxies, same as a
    // real webview that hasn't expanded the tree node for either of them yet.

    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(converter);

    const resource = await webviewResourceSet.getResource(uriForId(hostIds.idFor(pkg)), true);
    const reconstructedPkg = resource!.getContents().get(0);
    const reconstructedClassifiersFeature = reconstructedPkg.eClass().getEStructuralFeature('eClassifiers')!;
    const classifiers = reconstructedPkg.eGet(reconstructedClassifiersFeature) as Iterable<{ eIsProxy(): boolean }>;

    expect([...classifiers]).toHaveLength(2);
  });

  it("returns Ecore's own classifiers without asking the host", async () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const hostIds = new ObjectIdMap();
    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewResourceSet.getUriConverterRegistry().register(new FakeHostUriConverter());

    const resolved = await resolveHostObject(
      webviewResourceSet,
      ecore.getEClassifier(),
      hostIds.idFor(ecore.getEModelElement())
    );

    expect(resolved).toBe(ecore.getEModelElement());
  });
});
