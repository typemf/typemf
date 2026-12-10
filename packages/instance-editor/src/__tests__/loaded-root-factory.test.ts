import {
  DynamicEFactoryImpl,
  EcoreFactory,
  EcorePackageImpl,
  EFactory,
  EPackage,
  EPackageRegistryImpl,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { setFactoryOfLoadedRoot } from '../loaded-root-factory.js';
import { ObjectIdMap } from '../object-id-map.js';
import { snapshotObject } from '../snapshot-object.js';
import { registerHostProtocol, uriForId } from '../snapshot-serializer.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

const ecore = EcorePackageImpl.eINSTANCE;
const ecoreFactory = ecore.getEFactoryInstance() as EcoreFactory;
const ECORE_ECORE = readFileSync(new URL('../../../../ecore-workspace/Ecore.ecore', import.meta.url), 'utf8');

/** Not registered; one class and a subpackage. */
const OTHER_ECORE = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="other" nsURI="http://example.org/other" nsPrefix="other">
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
  </eClassifiers>
  <eSubpackages name="sub" nsURI="http://example.org/other/sub" nsPrefix="sub">
    <eClassifiers xsi:type="ecore:EClass" name="Shelf"/>
  </eSubpackages>
</ecore:EPackage>
`;

const NO_NS_URI_ECORE = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="bare">
  <eClassifiers xsi:type="ecore:EClass" name="Thing"/>
</ecore:EPackage>
`;

/** Serves a fixed text for each `mem:/<name>`. */
class InMemoryUriConverter implements UriConverter {
  constructor(private readonly files: Record<string, string>) {}
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'mem';
  }
  async readBinary(uri: URI): Promise<Uint8Array> {
    const text = this.files[uri.getPath().replace(/^\//, '')];
    if (text === undefined) throw new Error(`no file '${uri.toString()}'`);
    return new TextEncoder().encode(text);
  }
  async writeBinary(): Promise<void> {}
  async exists(uri: URI): Promise<boolean> {
    return this.files[uri.getPath().replace(/^\//, '')] !== undefined;
  }
}

/** Serves a fresh snapshot of every object the host has an id for, as the extension does. */
class LiveHostUriConverter implements UriConverter {
  constructor(private readonly hostIds: ObjectIdMap) {}
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'typemf-host';
  }
  async readBinary(uri: URI): Promise<Uint8Array> {
    const obj = this.hostIds.objectFor(uri.getPath().replace(/^\//, ''));
    if (!obj) throw new Error(`no object known for '${uri.toString()}'`);
    return new TextEncoder().encode(JSON.stringify(snapshotObject(obj, this.hostIds)));
  }
  async writeBinary(): Promise<void> {
    throw new Error('not supported');
  }
  async exists(uri: URI): Promise<boolean> {
    return this.hostIds.objectFor(uri.getPath().replace(/^\//, '')) !== undefined;
  }
}

/** Loads `name` as the editor does: Ecore registered, then the root's factory set. */
async function open(name: string) {
  const registry = new EPackageRegistryImpl();
  registry.register(ecore);
  const resourceSet = new ResourceSetImpl(registry);
  registerXmiFormat(resourceSet.getResourceFactoryRegistry());
  resourceSet.getUriConverterRegistry().register(
    new InMemoryUriConverter({
      'Ecore.ecore': ECORE_ECORE,
      'other.ecore': OTHER_ECORE,
      'bare.ecore': NO_NS_URI_ECORE,
    })
  );
  const resource = resourceSet.createResource(URI.parse(`mem:/${name}`))!;
  await resource.load();
  expect(resource.getErrors().map((e) => e.message)).toEqual([]);
  const root = resource.getContents().get(0) as EPackage;
  setFactoryOfLoadedRoot(root, registry);
  return root;
}

describe('setFactoryOfLoadedRoot (#127)', () => {
  afterEach(() => {
    // A failure must not leave Ecore without its factory for the other tests of this worker.
    if (ecore.getEFactoryInstance() !== ecoreFactory) ecore.setEFactoryInstance(ecoreFactory);
  });

  it('leaves the registered package its factory when its own .ecore file is opened', async () => {
    await open('Ecore.ecore');

    // Booleans only: a failing comparison of EObjects makes vitest print the whole model.
    expect(ecore.getEFactoryInstance() === ecoreFactory).toBe(true);
    expect(ecoreFactory.getEPackage() === ecore).toBe(true);
    expect(() => EcorePackageImpl.init(ecoreFactory)).not.toThrow();
  });

  it('still loads another .ecore file afterwards', async () => {
    await open('Ecore.ecore');

    const other = await open('other.ecore');
    expect(other.getEClassifiers().map((c) => c.getName())).toEqual(['Book']);
    expect(other.getESubpackages().get(0).getName()).toBe('sub');
  });

  it('gives the loaded copy a factory of its own that is not dynamic', async () => {
    const copy = await open('Ecore.ecore');

    const factory = copy.getEFactoryInstance();
    expect(factory !== undefined).toBe(true);
    expect(factory === ecoreFactory).toBe(false);
    expect(factory instanceof DynamicEFactoryImpl).toBe(false);
    expect(factory?.getEPackage() === copy).toBe(true);
  });

  it('gives no factory to a root whose nsURI is not registered, or that has none', async () => {
    expect((await open('other.ecore')).getEFactoryInstance() === undefined).toBe(true);
    expect((await open('bare.ecore')).getEFactoryInstance() === undefined).toBe(true);
  });

  it("lets the webview see the copy's classes as not dynamic", async () => {
    const copy = await open('Ecore.ecore');
    const hostIds = new ObjectIdMap();
    const webviewSet = new ResourceSetImpl();
    registerHostProtocol(webviewSet.getResourceFactoryRegistry(), new WebviewObjectRegistry());
    webviewSet.getUriConverterRegistry().register(new LiveHostUriConverter(hostIds));

    const webviewCopy = (await webviewSet.getResource(uriForId(hostIds.idFor(copy)), true))!
      .getContents()
      .get(0) as EPackage;
    let factory: EFactory | undefined = webviewCopy.getEFactoryInstance();
    if (factory?.eIsProxy()) factory = (await webviewSet.resolve(factory)) as EFactory;

    // The condition of needsEagerOwnFeatures for the copy's classifiers.
    expect(factory !== undefined).toBe(true);
    expect(factory?.eIsProxy()).toBe(false);
    expect(factory instanceof DynamicEFactoryImpl).toBe(false);
  });
});
