import { describe, expect, it } from 'vitest';
import { EObject } from '../../metamodel/types/EObject.js';
import { createInstanceOf } from '../../metamodel/impl/metamodel-helpers.js';
import { EReferenceImpl } from '../../metamodel/impl/EReferenceImpl.js';
import { buildSampleMetamodel } from '../../metamodel/__tests__/sample-metamodel.js';
import { computeFragment, resolveFragment } from '../eobject-address.js';
import { EcorePackageImpl } from '../../metamodel/impl/EcorePackageImpl.js';
// Ecore must be initialized before metaclass instances can be created.
void EcorePackageImpl.eINSTANCE;

describe('computeFragment / resolveFragment', () => {
  it('prefers the ID-attribute form when the target has an ID set', () => {
    const { libraryClass, bookClass, booksRef, titleAttr } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);

    const roots = [library];
    expect(computeFragment(book, roots)).toBe('Book_Dune');
    expect(resolveFragment('Book_Dune', roots)).toBe(book);
  });

  it('falls back to a positional path when there is no ID set', () => {
    const { libraryClass, bookClass, booksRef } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const untitled = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(v: EObject): void }).add(untitled);

    const roots = [library];
    expect(computeFragment(untitled, roots)).toBe('/0/books/0');
    expect(resolveFragment('/0/books/0', roots)).toBe(untitled);
  });

  it('gives an object whose ID attribute is set to no value no ID', () => {
    const { libraryClass, bookClass, booksRef, titleAttr } = buildSampleMetamodel();
    // With a default, an attribute set to undefined is set, but has no value.
    titleAttr.setEType(EcorePackageImpl.eINSTANCE.getEString());
    titleAttr.setDefaultValueLiteral('Untitled');
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);
    book.eSet(titleAttr, undefined);
    expect(book.eIsSet(titleAttr)).toBe(true);

    expect(computeFragment(book, [library])).toBe('/0/books/0');
    expect(book.fullId()).not.toBe('Book_undefined');
    expect(resolveFragment('Book_undefined', [library])).toBeUndefined();
  });

  it('resolves a positional path through a single-valued containment feature', () => {
    const { libraryClass, bookClass, titleAttr } = buildSampleMetamodel();
    const coverRef = new EReferenceImpl();
    coverRef.setName('cover');
    coverRef.setEType(bookClass);
    coverRef.setContainment(true);
    coverRef.setUpperBound(1);
    coverRef.setFeatureID(99);
    coverRef.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(coverRef);

    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    library.eSet(coverRef, book);

    const roots = [library];
    expect(computeFragment(book, roots)).toBe('Book_Dune'); // has an ID -> still prefers it
  });

  it('resolveFragment returns undefined (not throw) for an unknown ID', () => {
    const { libraryClass } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    expect(resolveFragment('Book_DoesNotExist', [library])).toBeUndefined();
  });

  it('resolveFragment throws for a malformed positional path', () => {
    const { libraryClass } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    expect(() => resolveFragment('/0/notAFeature', [library])).toThrow(/no feature 'notAFeature'/);
  });

  it('resolveFragment returns undefined for a path through an unset single-valued feature, as EMF', () => {
    const { libraryClass, bookClass, booksRef } = buildSampleMetamodel();
    const coverRef = new EReferenceImpl();
    coverRef.setName('cover');
    coverRef.setEType(libraryClass);
    coverRef.setContainment(true);
    coverRef.setFeatureID(99);
    coverRef.setEContainingClass(libraryClass);
    libraryClass.getEStructuralFeatures().add(coverRef);
    const library = createInstanceOf(libraryClass);
    (library.eGet(booksRef) as { add(v: EObject): void }).add(createInstanceOf(bookClass));

    expect(resolveFragment('/0/cover', [library])).toBeUndefined();
    expect(resolveFragment('/0/cover/books/0', [library])).toBeUndefined();
  });

  it('resolveFragment throws for a segment through an attribute', () => {
    const { libraryClass, bookClass, booksRef, titleAttr } = buildSampleMetamodel();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    (library.eGet(booksRef) as { add(v: EObject): void }).add(book);

    expect(() => resolveFragment('/0/books/0/title', [library])).toThrow(
      "Positional path '/0/books/0/title': 'title' of 'Book' is not a reference."
    );
    expect(() => resolveFragment('/0/books/0/title/books/0', [library])).toThrow(
      /'title' of 'Book' is not a reference/
    );
  });

  it('computeFragment throws when the target is unreachable from the given roots', () => {
    const { bookClass } = buildSampleMetamodel();
    const orphan = createInstanceOf(bookClass);
    expect(() => computeFragment(orphan, [])).toThrow(/not reachable/);
  });
});
