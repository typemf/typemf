import {
  DynamicEFactoryImpl,
  EClass,
  EcorePackageImpl,
  EList,
  EObject,
  EPackage,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

/**
 * Unset and default attribute values, and single-valued references with two tokens, in XMI (#51).
 * The expected documents are what EMF 2.42 writes and loads for the same metamodel (`Probe.java`
 * and `tok*.xmi` of the EMF check of #51).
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

const E = 'http://www.eclipse.org/emf/2002/Ecore#//';
const ecore = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="lib" nsURI="http://example.org/lib51" nsPrefix="lib">
  <eClassifiers xsi:type="ecore:EClass" name="Library">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="featured" eType="#//Book"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="ecore:EDataType ${E}EString" iD="true"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="pages" eType="ecore:EDataType ${E}EInt"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="ratio" eType="ecore:EDataType ${E}EDouble"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="ecore:EDataType ${E}EString" defaultValueLiteral="none"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="next" eType="#//Book"/>
  </eClassifiers>
</ecore:EPackage>`;

async function open(body: string, rootAttributes = '') {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/lib.ecore', ecore);
  converter.put(
    'mem:/doc.xmi',
    `<?xml version="1.0" encoding="UTF-8"?>
<lib:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lib="http://example.org/lib51"${rootAttributes}>
${body}
</lib:Library>`
  );
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  const ecoreResource = (await set.getResource(URI.parse('mem:/lib.ecore'), true))!;
  await set.resolveAll(ecoreResource);
  const pkg = ecoreResource.getContents().get(0) as EPackage;
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);

  const resource = (await set.getResource(URI.parse('mem:/doc.xmi'), true))!;
  const library = resource.getContents().get(0)!;
  const feature = (className: string, name: string) =>
    (pkg.getEClassifier(className) as EClass).getEStructuralFeature(name)!;
  const books = library.eGet(feature('Library', 'books')) as EList<EObject>;
  const title = (o: unknown) => (o as EObject | undefined)?.eGet(feature('Book', 'title'));
  return { converter, resource, library, books, feature, title };
}

describe('attributes that hold their default or no value (#51)', () => {
  it('does not save an attribute set to its default, as EMF', async () => {
    const { converter, resource, books, feature } = await open('  <books title="a" pages="0" label="none"/>');
    const book = books.get(0);
    expect(book.eIsSet(feature('Book', 'pages'))).toBe(false);
    expect(book.eIsSet(feature('Book', 'label'))).toBe(false);
    book.eSet(feature('Book', 'pages'), 0);
    await resource.save();
    expect(converter.text('mem:/doc.xmi')).toContain('<books title="a"/>');
  });

  it('does not write an attribute that is set but holds no value, as EMF', async () => {
    const { converter, resource, books, feature } = await open('  <books title="a"/>');
    books.get(0).eSet(feature('Book', 'label'), undefined);
    expect(books.get(0).eIsSet(feature('Book', 'label'))).toBe(true);
    await resource.save();
    expect(converter.text('mem:/doc.xmi')).toContain('<books title="a"/>');
  });
});

describe('-0 (#51)', () => {
  it('keeps -0 of an EDouble set and writes it as -0, as EMF (-0.0); an EInt has no -0', async () => {
    const { converter, resource, books, feature } = await open('  <books title="a" pages="-0" ratio="-0.0"/>');
    const book = books.get(0);
    expect(book.eIsSet(feature('Book', 'pages'))).toBe(false);
    expect(book.eIsSet(feature('Book', 'ratio'))).toBe(true);
    expect(Object.is(book.eGet(feature('Book', 'ratio')), -0)).toBe(true);
    await resource.save();
    expect(converter.text('mem:/doc.xmi')).toContain('<books title="a" ratio="-0"/>');
  });
});

describe('a single-valued reference with two tokens (#51)', () => {
  it('takes the last token, as EMF', async () => {
    const { library, feature, title } = await open('  <books title="a"/>\n  <books title="b"/>', ' featured="a b"');
    expect(title(library.eGet(feature('Library', 'featured')))).toBe('b');
  });

  it('takes the last token also when the first one is a forward reference', async () => {
    const { books, feature, title } = await open(
      '  <books title="a"/>\n  <books title="b" next="a c"/>\n  <books title="c"/>'
    );
    expect(title(books.get(1).eGet(feature('Book', 'next')))).toBe('c');
  });

  it('takes the last token where EMF keeps a forward one (documented difference)', async () => {
    // EMF sets a token that resolves while parsing at once and defers a forward one to the end
    // of the document, so for "c a" it ends with c; TypeMF resolves all tokens after parsing.
    const { books, feature, title } = await open(
      '  <books title="a"/>\n  <books title="b" next="c a"/>\n  <books title="c"/>'
    );
    expect(title(books.get(1).eGet(feature('Book', 'next')))).toBe('a');
  });
});
