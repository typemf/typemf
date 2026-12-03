import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EClassImpl,
  EcorePackageImpl,
  EObjectSerializer,
  EPackageImpl,
  ResourceImpl,
  URI,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { readOnlyReason } from '../read-only-reason.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

void EcorePackageImpl.eINSTANCE;

function resource(uri: string): ResourceImpl {
  return new ResourceImpl(URI.parse(uri), {} as EObjectSerializer);
}

function buildPackage() {
  const pkg = new EPackageImpl();
  pkg.setName('library');
  pkg.setNsURI('https://example.com/library');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  pkg.getEClassifiers().add(bookClass);
  return { pkg, bookClass };
}

describe('readOnlyReason', () => {
  it('allows changing an object of the document', () => {
    const document = resource('file:///models/a.json');
    const { bookClass } = buildPackage();
    const book = createInstanceOf(bookClass);
    document.getContents().add(book);

    expect(readOnlyReason(book, document)).toBeUndefined();
  });

  it('names the other file an object belongs to, relative to the document', () => {
    const document = resource('file:///models/a.json');
    const other = resource('file:///models/features/b.uvl');
    const { bookClass } = buildPackage();
    const book = createInstanceOf(bookClass);
    other.getContents().add(book);

    expect(readOnlyReason(book, document)).toBe("It belongs to 'features/b.uvl', which this editor does not save.");
  });

  it('names the registered package an element belongs to', () => {
    const { bookClass } = buildPackage();

    expect(readOnlyReason(bookClass, resource('file:///models/a.json'))).toBe(
      "It belongs to the registered package 'https://example.com/library'."
    );
  });

  it('refuses an object that belongs nowhere', () => {
    const { bookClass } = buildPackage();

    expect(readOnlyReason(createInstanceOf(bookClass), resource('file:///models/a.json'))).toBe(
      'It is not part of this document.'
    );
  });
});

describe('WebviewObjectRegistry.readOnlyReasonFor', () => {
  it("treats Ecore's own elements as read-only", () => {
    const registry = new WebviewObjectRegistry();

    expect(registry.readOnlyReasonFor(EcorePackageImpl.eINSTANCE.getEString())).toBe('It is part of Ecore itself.');
    expect(registry.readOnlyReasonFor(buildPackage().bookClass)).toBeUndefined();
  });
});
