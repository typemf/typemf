import {
  createProxy,
  EClass,
  EcorePackageImpl,
  EList,
  EObject,
  EOperation,
  EPackage,
  EReference,
  getProxyURI,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

/**
 * An `.ecore` file writes every non-containment reference as an attribute, also one into another
 * document, as EMF's Ecore resource does (`EcoreResourceFactoryImpl` sets
 * `OPTION_USE_ENCODED_ATTRIBUTE_STYLE`). The expected attributes are what EMF 2.42 writes for the
 * same model, run for #101.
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

const header = (name: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="${name}" nsURI="http://example.org/${name}101" nsPrefix="${name}">`;

const bEcore = `${header('b')}
  <eClassifiers xsi:type="ecore:EClass" name="B"/>
</ecore:EPackage>`;

/** The references into other documents as href children, as TypeMF wrote them before. */
const aEcore = `${header('a')}
  <eClassifiers xsi:type="ecore:EClass" name="A"/>
  <eClassifiers xsi:type="ecore:EClass" name="C">
    <eSuperTypes href="#//A"/>
    <eSuperTypes href="b.ecore#//B"/>
    <eSuperTypes href="platform:/resource/p/d.ecore#//D"/>
    <eOperations name="op">
      <eExceptions xsi:type="ecore:EClass" href="b.ecore#//B"/>
      <eExceptions xsi:type="ecore:EDataType" href="http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    </eOperations>
    <eStructuralFeatures xsi:type="ecore:EReference" name="toA" eType="#//A"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="toB">
      <eType xsi:type="ecore:EClass" href="b.ecore#//B"/>
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EReference" name="toSelf">
      <eType xsi:type="ecore:EClass" href="a.ecore#//C"/>
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name">
      <eType xsi:type="ecore:EDataType" href="http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    </eStructuralFeatures>
  </eClassifiers>
</ecore:EPackage>`;

function newResourceSet(converter: UriConverter): ResourceSetImpl {
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  return set;
}

async function loadA(converter: InMemoryUriConverter) {
  const resource = (await newResourceSet(converter).getResource(URI.parse('mem:/m/a.ecore'), true))!;
  const pkg = resource.getContents().get(0) as EPackage;
  const c = pkg.getEClassifier('C') as EClass;
  return { resource, pkg, c, feature: (name: string) => c.getEStructuralFeature(name) as EReference };
}

/** The value of attribute `name` on the element that has `name="<owner>"`. */
function attributeOf(xml: string, owner: string, name: string): string | undefined {
  const element = new RegExp(`<[^<>]* name="${owner}"[^<>]*>`).exec(xml)?.[0];
  return element ? new RegExp(` ${name}="([^"]*)"`).exec(element)?.[1] : undefined;
}

describe('.ecore files in the encoded attribute style, as Eclipse writes them', () => {
  async function saved() {
    const converter = new InMemoryUriConverter();
    converter.put('mem:/m/a.ecore', aEcore);
    converter.put('mem:/m/b.ecore', bEcore);
    const { resource } = await loadA(converter);
    await resource.save();
    return { converter, xml: converter.text('mem:/m/a.ecore') };
  }

  it('writes a mixed list of local and cross-document references in one attribute', async () => {
    const { xml } = await saved();
    expect(attributeOf(xml, 'C', 'eSuperTypes')).toBe('#//A b.ecore#//B platform:/resource/p/d.ecore#//D');
    expect(xml).not.toContain('href=');
  });

  it("puts the target's class before a reference whose type is abstract", async () => {
    const { xml } = await saved();
    expect(attributeOf(xml, 'toA', 'eType')).toBe('#//A');
    expect(attributeOf(xml, 'toB', 'eType')).toBe('ecore:EClass b.ecore#//B');
    expect(attributeOf(xml, 'name', 'eType')).toBe('ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString');
    expect(attributeOf(xml, 'op', 'eExceptions')).toBe(
      'ecore:EClass b.ecore#//B ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString'
    );
  });

  it('writes a proxy into the document itself as "#fragment", without a class', async () => {
    const { xml } = await saved();
    expect(attributeOf(xml, 'toSelf', 'eType')).toBe('#//C');
  });

  it('reads its own output back', async () => {
    const { converter } = await saved();
    const { resource, pkg, c, feature } = await loadA(converter);

    expect(resource.getErrors()).toEqual([]);
    const superTypes = (c.eGet(EcorePackageImpl.eINSTANCE.getEClass_ESuperTypes()) as EList<EObject>).toArray();
    expect(superTypes[0] === pkg.getEClassifier('A')).toBe(true);
    expect(superTypes.slice(1).map((t) => getProxyURI(t)?.toString())).toEqual([
      'mem:/m/b.ecore#//B',
      'platform:/resource/p/d.ecore#//D',
    ]);
    const toB = feature('toB').eGet(EcorePackageImpl.eINSTANCE.getETypedElement_EType()) as EObject;
    expect(getProxyURI(toB)?.toString()).toBe('mem:/m/b.ecore#//B');
    expect(toB.eClass().getName()).toBe('EClass');
    const op = c.getEOperations().get(0) as EOperation;
    const exceptions = (op.eGet(EcorePackageImpl.eINSTANCE.getEOperation_EExceptions()) as EList<EObject>)
      .toArray()
      .map((e) => e.eClass().getName());
    expect(exceptions).toEqual(['EClass', 'EDataType']);
  });

  it('writes a proxy without a fragment as an href child, which an attribute could not hold', async () => {
    const converter = new InMemoryUriConverter();
    converter.put('mem:/m/a.ecore', aEcore);
    converter.put('mem:/m/b.ecore', bEcore);
    const { resource, c } = await loadA(converter);
    const superTypes = c.eGet(EcorePackageImpl.eINSTANCE.getEClass_ESuperTypes()) as EList<EObject>;
    superTypes.addUnique(createProxy(EcorePackageImpl.eINSTANCE.getEClass(), URI.parse('mem:/m/b.ecore')));

    await resource.save();

    expect(converter.text('mem:/m/a.ecore')).toContain('<eSuperTypes href="b.ecore"/>');
  });
});
