import {
  DynamicEFactoryImpl,
  EClass,
  EcorePackageImpl,
  EList,
  EObject,
  EPackage,
  EStructuralFeature,
  Resource,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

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

const libraryEcore = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="library" nsURI="https://example.org/library" nsPrefix="library">
  <eClassifiers xsi:type="ecore:EClass" name="Library">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="readers" upperBound="-1" eType="#//Reader" containment="true"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Reader">
    <eStructuralFeatures xsi:type="ecore:EReference" name="favourite" eType="#//Book"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="read" upperBound="-1" eType="#//Book"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
  </eClassifiers>
</ecore:EPackage>`;

const aXmi = `<library:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:library="https://example.org/library">
  <readers>
    <favourite href="b.xmi#//@books.1"/>
    <read href="b.xmi#//@books.1"/>
  </readers>
</library:Library>`;

const bXmi = `<library:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:library="https://example.org/library">
  <books title="Dune"/>
  <books title="Emma"/>
</library:Library>`;

/** Loads `a.xmi`, whose reader refers to Emma, the second book of `b.xmi`. */
async function openLibraries() {
  const converter = new InMemoryUriConverter();
  converter.put('mem:/library.ecore', libraryEcore);
  converter.put('mem:/a.xmi', aXmi);
  converter.put('mem:/b.xmi', bXmi);
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
  const pkg = (await set.getResource(URI.parse('mem:/library.ecore'), true))!.getContents().get(0) as EPackage;
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  set.getPackageRegistry().register(pkg);

  const eClass = (name: string) => pkg.getEClassifier(name) as EClass;
  const feature = (className: string, name: string) => eClass(className).getEStructuralFeature(name)!;
  const favourite = feature('Reader', 'favourite');
  const read = feature('Reader', 'read');
  const books = feature('Library', 'books');

  const a = (await set.getResource(URI.parse('mem:/a.xmi'), true))!;
  const reader = (a.getContents().get(0).eGet(feature('Library', 'readers')) as EList<EObject>).get(0);

  /** Inserts a new book before the others in `b.xmi`, so that Emma moves to `books.2`. */
  const insertBookBeforeOthers = (b: Resource) => {
    const aeneid = pkg.getEFactoryInstance()!.create(eClass('Book'));
    aeneid.eSet(feature('Book', 'title'), 'Aeneid');
    (b.getContents().get(0).eGet(books) as EList<EObject>).addAt(0, aeneid);
  };
  const resourceB = () => set.getResources().find((r) => r.getURI().toString() === 'mem:/b.xmi')!;
  const references = (resource: Resource, f: EStructuralFeature) =>
    new RegExp(`<${f.getName()} href="([^"]*)"`).exec(converter.text(resource.getURI().toString()))?.[1];

  return { set, a, reader, favourite, read, insertBookBeforeOthers, resourceB, references };
}

describe('replacing resolved proxies', () => {
  it('saves references with their targets current URI after resolveAll()', async () => {
    const { set, a, favourite, read, insertBookBeforeOthers, resourceB, references } = await openLibraries();

    expect(await set.resolveAll(a)).toEqual([]);
    insertBookBeforeOthers(resourceB());
    await a.save();
    await resourceB().save();

    expect(references(a, favourite)).toBe('b.xmi#//@books.2');
    expect(references(a, read)).toBe('b.xmi#//@books.2');
  });

  it('replaces the proxies of a many-valued reference with resolveFeature()', async () => {
    const { set, a, reader, read, insertBookBeforeOthers, resourceB, references } = await openLibraries();

    const value = (await set.resolveFeature(reader, read)) as EList<EObject>;
    expect(value.get(0).eIsProxy()).toBe(false);
    insertBookBeforeOthers(resourceB());
    await a.save();

    expect(references(a, read)).toBe('b.xmi#//@books.2');
  });

  it('saves a proxy that was only resolved, not replaced, as it was read', async () => {
    const { set, a, reader, favourite, insertBookBeforeOthers, resourceB, references } = await openLibraries();

    await set.resolve(reader.eGet(favourite) as EObject);
    insertBookBeforeOthers(resourceB());
    await a.save();

    expect(references(a, favourite)).toBe('b.xmi#//@books.1');
  });
});
