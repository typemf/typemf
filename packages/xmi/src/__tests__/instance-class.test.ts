import {
  DynamicEFactoryImpl,
  EClass,
  EcorePackageImpl,
  EObject,
  EPackage,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

/**
 * Attributes of data types known by their instance class, characters and dates, in XMI (#110). The
 * documents are those of the EMF check of #110 (`a.xmi`, `b.xmi`, `eclipse-b.xmi`).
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

const ecore = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="p" nsURI="http://example.org/p110" nsPrefix="p">
  <eClassifiers xsi:type="ecore:EDataType" name="Percent" instanceClassName="int"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Ratio" instanceClassName="java.lang.Double"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Ch" instanceClassName="char"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Color" instanceClassName="com.example.Color"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Day" instanceClassName="java.util.Date"/>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="pct" eType="#//Percent"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="ratio" eType="#//Ratio"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="ch" eType="#//Ch"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="color" eType="#//Color"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="day" eType="#//Day"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="c" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EChar"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="when" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EDate"/>
  </eClassifiers>
</ecore:EPackage>`;

async function open(attributes: string) {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/p.ecore', ecore);
  converter.put(
    'mem:/b.xmi',
    `<?xml version="1.0" encoding="UTF-8"?>
<p:Book xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:p="http://example.org/p110" ${attributes}/>`
  );
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  const ecoreResource = (await set.getResource(URI.parse('mem:/p.ecore'), true))!;
  await set.resolveAll(ecoreResource);
  const pkg = ecoreResource.getContents().get(0) as EPackage;
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);
  const resource = (await set.getResource(URI.parse('mem:/b.xmi'), true))!;
  const book = resource.getContents().get(0) as EObject;
  const bookClass = pkg.getEClassifier('Book') as EClass;
  const f = (name: string) => bookClass.getEStructuralFeature(name)!;
  const save = async () => {
    await resource.save();
    return converter.text('mem:/b.xmi');
  };
  return { book, f, resource, save };
}

describe('XMI attributes of a data type known by its instance class', () => {
  it('loads an int as a number, unset at its default, and does not write it', async () => {
    const { book, f, resource, save } = await open('pct="0" ratio="1.5"');
    expect(resource.getErrors()).toEqual([]);
    expect(book.eGet(f('pct'))).toBe(0);
    expect(book.eIsSet(f('pct'))).toBe(false);
    expect(book.eGet(f('ratio'))).toBe(1.5);
    const text = await save();
    expect(text).not.toContain('pct=');
    expect(text).toContain('ratio="1.5"');
  });

  it('loads a character written by Eclipse as its code', async () => {
    const { book, f, save } = await open('ch="65" c="5"');
    expect(book.eGet(f('ch'))).toBe('A');
    expect(book.eGet(f('c'))).toBe('\u0005');
    book.eSet(f('c'), '5');
    const text = await save();
    expect(text).toContain('ch="65"');
    expect(text).toContain('c="53"');
  });

  it('keeps the text of a data type with a class TypeMF does not know', async () => {
    const { book, f } = await open('color="red"');
    expect(book.eGet(f('color'))).toBe('red');
  });
});

describe('XMI dates', () => {
  it("loads Eclipse's date with its offset and TypeMF's earlier one with Z as UTC", async () => {
    // eclipse-b.xmi: what Eclipse wrote in Berlin after reading TypeMF's b.xmi below.
    const eclipse = await open('day="2026-01-01T23:00:00.000+0100"');
    const eclipseDate = eclipse.book.eGet(eclipse.f('day')) as Date;
    expect(eclipseDate).toBeInstanceOf(Date);
    expect(eclipseDate.getTime()).toBe(Date.UTC(2026, 0, 1, 22));
    expect(await eclipse.save()).toContain('day="2026-01-01T22:00:00.000+0000"');
    // b.xmi: EMF reads the Z as local time, TypeMF as UTC, as TypeMF meant it when writing it.
    const typemf = await open('day="2026-01-01T23:00:00.000Z"');
    expect((typemf.book.eGet(typemf.f('day')) as Date).getTime()).toBe(Date.UTC(2026, 0, 1, 23));
    expect(await typemf.save()).toContain('day="2026-01-01T23:00:00.000+0000"');
  });

  it("writes a date in EMF's first format, in UTC", async () => {
    const { book, f, save } = await open('');
    book.eSet(f('when'), new Date(Date.UTC(2026, 0, 1, 23)));
    book.eSet(f('day'), new Date(Date.UTC(2026, 0, 1, 23)));
    const text = await save();
    expect(text).toContain('when="2026-01-01T23:00:00.000+0000"');
    expect(text).toContain('day="2026-01-01T23:00:00.000+0000"');
  });
});
