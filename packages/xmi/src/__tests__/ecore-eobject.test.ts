import {
  DynamicEFactoryImpl,
  EAnnotation,
  EClass,
  EClassifier,
  EcorePackageImpl,
  EList,
  EObject,
  EPackage,
  getProxyURI,
  Resource,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it, vi } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

/** References typed Ecore's `EObject` (#87). The documents and expected values are those of an EMF 2.42 run. */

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

const ecoreHeader = (name: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="${name}" nsURI="https://example.org/${name}" nsPrefix="${name}">`;

const E_OBJECT = 'ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject';

const anyrefEcore = `${ecoreHeader('anyref')}
  <eClassifiers xsi:type="ecore:EClass" name="Holder">
    <eStructuralFeatures xsi:type="ecore:EReference" name="anything" upperBound="-1" eType="${E_OBJECT}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="owned" eType="${E_OBJECT}" containment="true"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Other"/>
</ecore:EPackage>`;

const holderXmi = `<?xml version="1.0" encoding="ASCII"?>
<anyref:Holder xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:anyref="https://example.org/anyref">
  <anything href="other.xmi#/"/>
  <owned/>
</anyref:Holder>`;

const otherXmi = `<?xml version="1.0" encoding="ASCII"?>
<anyref:Other xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:anyref="https://example.org/anyref"/>`;

const annrefEcore = (references: string) => `${ecoreHeader('annref')}
  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eAnnotations source="x" references="${references}">
      <contents xsi:type="ecore:EClass" name="Inner"/>
    </eAnnotations>
  </eClassifiers>
</ecore:EPackage>`;

const ecore = EcorePackageImpl.eINSTANCE;

/** `nsURI#name` of an object's class; a failed comparison of the classes themselves prints the whole metamodel. */
const classOf = (obj: EObject) => nameOf(obj.eClass());
const nameOf = (classifier: EClassifier) => `${classifier.getEPackage()?.getNsURI()}#${classifier.getName()}`;
const E_OBJECT_NAME = `${ecore.getNsURI()}#EObject`;

/** Replaces the proxies in `resource`; the reasons why some stay. */
async function resolveAll(set: ResourceSetImpl, resource: Resource): Promise<string[]> {
  return (await set.resolveAll(resource)).map((u) => u.error.message);
}

async function openAnyref() {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/anyref.ecore', anyrefEcore);
  converter.put('mem:/holder.xmi', holderXmi);
  converter.put('mem:/other.xmi', otherXmi);
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(ecore);
  const resource = (await set.getResource(URI.parse('mem:/anyref.ecore'), true))!;
  const pkg = resource.getContents().get(0) as EPackage;
  const holderClass = pkg.getEClassifier('Holder') as EClass;
  const anything = holderClass.getEStructuralFeature('anything')!;
  const owned = holderClass.getEStructuralFeature('owned')!;
  return { converter, set, resource, pkg, anything, owned };
}

/** As openAnyref(), then loads `holder.xmi` with the package. */
async function openHolder() {
  const model = await openAnyref();
  const { set, resource, pkg } = model;
  expect(await resolveAll(set, resource)).toEqual([]);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);
  const document = (await set.getResource(URI.parse('mem:/holder.xmi'), true))!;
  expect(document.getErrors()).toEqual([]);
  return { ...model, document, holder: document.getContents().get(0) };
}

describe("a reference typed Ecore's EObject", () => {
  it('has a type that resolves to the classifier and is saved as it was read', async () => {
    const { converter, set, resource, anything, owned } = await openAnyref();

    expect(nameOf((await set.resolve(anything.getEType()!)) as EClass)).toBe(E_OBJECT_NAME);
    expect(nameOf((await set.resolve(owned.getEType()!)) as EClass)).toBe(E_OBJECT_NAME);

    await resource.save();
    expect(converter.text('mem:/anyref.ecore').split(`eType="${E_OBJECT}"`)).toHaveLength(3);
  });

  it('loads an href as a proxy of EObject, which resolveAll() replaces by any object', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { set, document, holder, anything } = await openHolder();
      const list = holder.eGet(anything) as EList<EObject>;
      expect(list.size()).toBe(1);
      expect(list.get(0).eIsProxy()).toBe(true);
      expect(classOf(list.get(0))).toBe(E_OBJECT_NAME);
      expect(getProxyURI(list.get(0))?.toString()).toBe('mem:/other.xmi#/');

      expect(await resolveAll(set, document)).toEqual([]);
      expect(list.get(0).eIsProxy()).toBe(false);
      expect(classOf(list.get(0))).toBe('https://example.org/anyref#Other');
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('loads a child without xsi:type as an EObject and writes it back', async () => {
    const { converter, document, holder, owned } = await openHolder();
    expect(classOf(holder.eGet(owned) as EObject)).toBe(E_OBJECT_NAME);

    await document.save();
    const xml = converter.text('mem:/holder.xmi').replace(/>\s+</g, '><');
    expect(xml).toContain('<anything href="other.xmi#/"/><owned/></anyref:Holder>');
  });
});

describe('the references of an annotation in an .ecore file', () => {
  it.each(['anyref.ecore#//Other', '#//Node anyref.ecore#//Other'])('keep %s', async (references) => {
    const { converter, set } = await openAnyref();
    converter.put('mem:/annref.ecore', annrefEcore(references));

    const resource = (await set.getResource(URI.parse('mem:/annref.ecore'), true))!;
    expect(resource.getErrors()).toEqual([]);
    const node = (resource.getContents().get(0) as EPackage).getEClassifier('Node')!;
    const annotation: EAnnotation = node.getEAnnotations().get(0);
    const proxy = annotation.getReferences().toArray().at(-1)!;
    expect(proxy.eIsProxy()).toBe(true);
    expect(classOf(proxy)).toBe(E_OBJECT_NAME);

    await resource.save();
    expect(converter.text('mem:/annref.ecore')).toContain(
      `<eAnnotations source="x" references="${references}"><contents xsi:type="ecore:EClass" name="Inner"/></eAnnotations>`
    );

    expect(await resolveAll(set, resource)).toEqual([]);
    expect((annotation.getReferences().toArray().at(-1) as EClass).getName()).toBe('Other');
  });
});
