import {
  DynamicEFactoryImpl,
  EClassImpl,
  EcoreFactoryImpl,
  EcorePackageImpl,
  ENamedElement,
  EPackageImpl,
  EReferenceImpl,
  ResourceImpl,
  URI,
} from '@typemf/core';
import { XmiSerializer } from '@typemf/xmi';
import { describe, expect, it } from 'vitest';
import { findTypeCompatibleObjectsInPackage } from '../find-type-compatible-objects.js';
import { ObjectIdMap } from '../object-id-map.js';

function buildFixture() {
  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const bookClass = new EClassImpl();
  bookClass.setName('Book');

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
  pkg.getEClassifiers().addAll([libraryClass, bookClass]);
  for (const c of [libraryClass, bookClass]) c.setEPackage(pkg);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  return { pkg, libraryClass, bookClass, booksRef };
}

describe('findTypeCompatibleObjectsInPackage', () => {
  it('finds every classifier of the requested type, walking the package like a resource root', () => {
    const { pkg, libraryClass, bookClass } = buildFixture();
    const objectIds = new ObjectIdMap();

    const candidateIds = findTypeCompatibleObjectsInPackage(pkg, EcorePackageImpl.eINSTANCE.getEClass(), objectIds);

    const resolved = candidateIds.map((id) => objectIds.objectFor(id));
    expect(resolved).toEqual(expect.arrayContaining([libraryClass, bookClass]));
  });

  it('also finds a classifier-owned feature, since it is contained in the package too', () => {
    const { pkg, booksRef } = buildFixture();
    const objectIds = new ObjectIdMap();

    const candidateIds = findTypeCompatibleObjectsInPackage(pkg, EcorePackageImpl.eINSTANCE.getEReference(), objectIds);

    expect(candidateIds.map((id) => objectIds.objectFor(id))).toEqual([booksRef]);
  });

  it("finds every object for Ecore's EObject in a package of a resource (#87)", () => {
    const { pkg, libraryClass, bookClass, booksRef } = buildFixture();
    new ResourceImpl(URI.parse('mem:/library.ecore'), new XmiSerializer()).getContents().add(pkg);
    const objectIds = new ObjectIdMap();

    const candidateIds = findTypeCompatibleObjectsInPackage(pkg, EcorePackageImpl.eINSTANCE.getEObject(), objectIds);

    const found = candidateIds.map((id) => objectIds.objectFor(id) as ENamedElement);
    expect(found.map((o) => o.getName())).toEqual([pkg, libraryClass, booksRef, bookClass].map((o) => o.getName()));
  });

  it('finds only what a document can refer to in a package without a resource, such as Ecore (#87)', async () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const objectIds = new ObjectIdMap();

    const found = findTypeCompatibleObjectsInPackage(ecore, ecore.getEObject(), objectIds).map((id) =>
      objectIds.objectFor(id)!
    );

    const kinds = new Set(found.map((o) => o.eClass().getName()));
    expect([...kinds].sort()).toEqual(['EAttribute', 'EClass', 'EDataType', 'EOperation', 'EReference']);
    expect(found.includes(ecore.getEObject())).toBe(true);
    expect(findTypeCompatibleObjectsInPackage(ecore, ecore.getEParameter(), objectIds)).toEqual([]);

    const { pkg } = buildFixture();
    const annotation = EcoreFactoryImpl.eINSTANCE.createEAnnotation();
    annotation.getReferences().addAll(found);
    pkg.getEAnnotations().add(annotation);
    const serializer = new XmiSerializer();
    const document = new ResourceImpl(URI.parse('mem:/library.ecore'), serializer);
    document.getContents().add(pkg);
    const xmi = new TextDecoder().decode(await serializer.serialize([pkg], document));
    expect(xmi).toContain('http://www.eclipse.org/emf/2002/Ecore#//EObject/eInvoke');
  });

  it("finds only its own instances for a user's class named EObject (#87)", () => {
    const { pkg } = buildFixture();
    const own = new EClassImpl();
    own.setName('EObject');
    pkg.getEClassifiers().add(own);

    expect(findTypeCompatibleObjectsInPackage(pkg, own, new ObjectIdMap())).toEqual([]);
  });

  it('returns nothing for a type nothing in the package matches', () => {
    const { pkg } = buildFixture();
    const objectIds = new ObjectIdMap();

    const candidateIds = findTypeCompatibleObjectsInPackage(
      pkg,
      EcorePackageImpl.eINSTANCE.getEAnnotation(),
      objectIds
    );

    expect(candidateIds).toEqual([]);
  });
});
