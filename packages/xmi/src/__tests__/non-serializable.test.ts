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
 * Attributes of a data type with `serializable="false"` in XMI. EMF loads their values but treats
 * them as transient when saving (`XMLSaveImpl.Lookup.featureKind`); EMF 2.40 saves `thing.xmi`
 * below as `<text:Thing … name="n"/>`.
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
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="text" nsURI="https://example.org/text" nsPrefix="text">
  <eClassifiers xsi:type="ecore:EClass" name="Thing">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="t" eType="#//Text"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="ts" upperBound="-1" eType="#//Text"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="#//Kind"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EDataType" name="Text" instanceClassName="java.lang.String" serializable="false"/>
  <eClassifiers xsi:type="ecore:EEnum" name="Kind" serializable="false">
    <eLiterals name="small"/>
    <eLiterals name="big" value="1"/>
  </eClassifiers>
</ecore:EPackage>`;

const thing = `<?xml version="1.0" encoding="UTF-8"?>
<text:Thing xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:text="https://example.org/text" t="hello" kind="big" name="n">
  <ts>a</ts>
  <ts>b</ts>
</text:Thing>`;

async function open() {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/text.ecore', ecore);
  converter.put('mem:/thing.xmi', thing);
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  const ecoreResource = (await set.getResource(URI.parse('mem:/text.ecore'), true))!;
  await set.resolveAll(ecoreResource);
  const pkg = ecoreResource.getContents().get(0) as EPackage;
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);
  const resource = (await set.getResource(URI.parse('mem:/thing.xmi'), true))!;
  const object = resource.getContents().get(0) as EObject;
  const thingClass = pkg.getEClassifier('Thing') as EClass;
  const f = (name: string) => thingClass.getEStructuralFeature(name)!;
  return { converter, object, f, resource };
}

describe('XMI attributes of a data type that is not serializable', () => {
  it('loads their values, as EMF does', async () => {
    const { object, f, resource } = await open();
    expect(resource.getErrors()).toEqual([]);
    expect(object.eGet(f('t'))).toBe('hello');
    expect([...(object.eGet(f('ts')) as EList<unknown>)]).toEqual(['a', 'b']);
    expect(object.eIsSet(f('kind'))).toBe(true);
  });

  it('leaves them out when saving, as EMF does', async () => {
    const { converter, resource } = await open();
    await resource.save();
    const text = converter.text('mem:/thing.xmi');
    expect(text).toContain(' name="n"');
    expect(text).not.toContain(' t=');
    expect(text).not.toContain('<ts>');
    expect(text).not.toContain('kind=');
  });
});
