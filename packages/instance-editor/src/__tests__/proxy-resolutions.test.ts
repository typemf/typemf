import {
  createInstanceOf,
  createProxy,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EcorePackageImpl,
  EClassImpl,
  EList,
  EObject,
  EObjectSerializer,
  EPackageImpl,
  EPackageRegistryImpl,
  EReferenceImpl,
  ResourceFactoryRegistryImpl,
  ResourceImpl,
  ResourceSetImpl,
  URI,
  UriConverter,
  UriConverterRegistryImpl,
} from '@typemf/core';
import { registerJsonFormat } from '@typemf/json';
import { describe, expect, it } from 'vitest';
import { handleApplyEditRequest } from '../handle-apply-edit-request.js';
import { EditRelay } from '../edit-relay.js';
import { handleGetObjectRequest } from '../handle-get-object-request.js';
import { GetObjectResponse, isApplyEditRequest } from '../host-message-protocol.js';
import { ObjectIdMap } from '../object-id-map.js';
import { ProxyResolutions } from '../proxy-resolutions.js';
import { registerHostProtocol, uriForId } from '../snapshot-serializer.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

void EcorePackageImpl.eINSTANCE;

const VARIABILITY_NS = 'http://example.com/variability';
const MAPPING_NS = 'http://example.com/mapping';
const DOCUMENT = URI.parse('file:///models/mapping.json');

/** The variability metamodel (features in a UVL file) and a mapping metamodel referring to it. */
function buildMetamodels() {
  const variability = new EPackageImpl();
  variability.setName('variability');
  variability.setNsURI(VARIABILITY_NS);
  variability.setEFactoryInstance(new DynamicEFactoryImpl());
  const featureClass = new EClassImpl();
  featureClass.setName('Feature');
  const featureName = new EAttributeImpl();
  featureName.setName('name');
  featureName.setEType(EcorePackageImpl.eINSTANCE.getEString());
  featureClass.getEStructuralFeatures().add(featureName);
  variability.getEClassifiers().add(featureClass);

  const mapping = new EPackageImpl();
  mapping.setName('mapping');
  mapping.setNsURI(MAPPING_NS);
  mapping.setEFactoryInstance(new DynamicEFactoryImpl());
  const mappingClass = new EClassImpl();
  mappingClass.setName('Mapping');
  const features = new EReferenceImpl();
  features.setName('variability');
  features.setEType(featureClass);
  features.setUpperBound(-1);
  const main = new EReferenceImpl();
  main.setName('main');
  main.setEType(featureClass);
  mappingClass.getEStructuralFeatures().addAll([features, main]);
  mapping.getEClassifiers().add(mappingClass);

  const shared = new EPackageRegistryImpl();
  shared.register(variability);
  shared.register(mapping);
  return { shared, featureClass, featureName, mappingClass, features, main };
}

type Metamodels = ReturnType<typeof buildMetamodels>;

class MemoryFiles implements UriConverter {
  readonly files = new Map<string, string>();
  readonly written: string[] = [];
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'file';
  }
  async readBinary(uri: URI): Promise<Uint8Array> {
    const text = this.files.get(uri.trimFragment().toString());
    if (text === undefined) throw new Error(`File not found: ${uri.trimFragment().toString()}`);
    return new TextEncoder().encode(text);
  }
  async writeBinary(uri: URI, content: Uint8Array): Promise<void> {
    this.written.push(uri.toString());
    this.files.set(uri.toString(), new TextDecoder().decode(content));
  }
  async exists(uri: URI): Promise<boolean> {
    return this.files.has(uri.trimFragment().toString());
  }
}

/** A read-only reader for "feature <name>" lines, as the ROAR-NET UVL reader is: saving throws. */
function registerUvlReader(registry: ResourceFactoryRegistryImpl, metamodels: Metamodels): void {
  // Also accepts a feature's position, `@<n>`, but writes the name, as EMF reads a positional
  // fragment and writes an ID.
  const findByName = (fragment: string, roots: EObject[]) =>
    roots.find((root) => root.eGet(metamodels.featureName) === fragment) ??
    (/^@\d+$/.test(fragment) ? roots[Number(fragment.slice(1))] : undefined);
  const serializer: EObjectSerializer = {
    deserialize: async (content) =>
      new TextDecoder()
        .decode(content)
        .split('\n')
        .filter((line) => line.startsWith('feature '))
        .map((line) => {
          const feature = createInstanceOf(metamodels.featureClass);
          feature.eSet(metamodels.featureName, line.slice('feature '.length));
          return feature;
        }),
    serialize: async () => {
      throw new Error('UVL files are read-only.');
    },
    peekReferencedNsURIs: async () => [VARIABILITY_NS],
    resolveFragment: findByName,
    computeFragment: (target) => String(target.eGet(metamodels.featureName)),
  };
  registry.registerForExtension('uvl', { createResource: (uri) => new ResourceImpl(uri, serializer) });
}

interface Setup {
  metamodels: Metamodels;
  files: MemoryFiles;
  factories: ResourceFactoryRegistryImpl;
}

function setup({ withUvlReader }: { withUvlReader: boolean }): Setup {
  const metamodels = buildMetamodels();
  const files = new MemoryFiles();
  const factories = new ResourceFactoryRegistryImpl();
  registerJsonFormat(factories);
  if (withUvlReader) registerUvlReader(factories, metamodels);
  files.files.set('file:///models/variability.uvl', 'feature constructive\nfeature local_search\n');
  return { metamodels, files, factories };
}

function newResourceSet({ metamodels, files, factories }: Setup): ResourceSetImpl {
  const packages = new EPackageRegistryImpl();
  packages.register(metamodels.shared.getPackage(MAPPING_NS)!);
  packages.register(metamodels.shared.getPackage(VARIABILITY_NS)!);
  const converters = new UriConverterRegistryImpl();
  converters.register(files);
  return new ResourceSetImpl(packages, factories, converters);
}

/** Writes mapping.json referring to `refs` (in variability) and `main`, as a document on disk. */
async function writeMappingDocument(s: Setup, refs: string[], main?: string): Promise<string> {
  const resourceSet = newResourceSet(s);
  const resource = resourceSet.createResource(DOCUMENT);
  const mapping = createInstanceOf(s.metamodels.mappingClass);
  const list = mapping.eGet(s.metamodels.features) as EList<EObject>;
  for (const ref of refs) list.add(createProxy(s.metamodels.featureClass, URI.parse(ref).resolve(DOCUMENT)));
  if (main) mapping.eSet(s.metamodels.main, createProxy(s.metamodels.featureClass, URI.parse(main).resolve(DOCUMENT)));
  resource.getContents().add(mapping);
  await resource.save();
  s.files.written.length = 0;
  return s.files.files.get(DOCUMENT.toString())!;
}

/** Opens mapping.json the way the editor does: proxies stay unresolved until shown. */
async function openDocument(s: Setup) {
  const resourceSet = newResourceSet(s);
  const resource = resourceSet.createResource(DOCUMENT);
  await resource.load();
  const document = {
    resource,
    objectIds: new ObjectIdMap(),
    proxies: new ProxyResolutions(resourceSet, () => resource.getURI(), s.metamodels.shared),
  };
  return { document, mapping: resource.getContents().get(0) };
}

async function snapshotOf(document: { objectIds: ObjectIdMap; proxies: ProxyResolutions }, id: string) {
  const response = await handleGetObjectRequest({ type: 'typemf/getObject', requestId: 'r', id }, document);
  expect(response.type).toBe('typemf/getObjectResult');
  return (response as GetObjectResponse).snapshot;
}

/** The webview side of `document`, with an edit relay posting into `sent`. */
function openInWebview(document: { objectIds: ObjectIdMap; proxies: ProxyResolutions }) {
  const sent: unknown[] = [];
  const registry = new WebviewObjectRegistry();
  const resourceSet = new ResourceSetImpl();
  registerHostProtocol(
    resourceSet.getResourceFactoryRegistry(),
    registry,
    new EditRelay({ postMessage: (m) => sent.push(m) })
  );
  resourceSet.getUriConverterRegistry().register({
    canHandle: (uri) => uri.getScheme() === 'typemf-host',
    readBinary: async (uri) =>
      new TextEncoder().encode(JSON.stringify(await snapshotOf(document, uri.getPath().replace(/^\//, '')))),
    writeBinary: async () => {},
    exists: async () => true,
  });
  const load = async (id: string) => (await resourceSet.getResource(uriForId(id), true))!.getContents().get(0);
  return { sent, registry, resourceSet, load };
}

describe('objects of other files', () => {
  it('are sent to the webview as read-only, the objects of the document are not', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive']);
    const { document, mapping } = await openDocument(s);

    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [targetId] = snapshot.references.variability as string[];

    expect(snapshot.readOnly).toBeUndefined();
    expect((await snapshotOf(document, targetId!)).readOnly).toBe(
      "It belongs to 'variability.uvl', which this editor does not save."
    );
  });

  it('cannot be changed through the host', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive']);
    const { document, mapping } = await openDocument(s);
    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [targetId] = snapshot.references.variability as string[];

    const response = handleApplyEditRequest(
      {
        type: 'typemf/applyEdit',
        requestId: 'e1',
        objectId: targetId!,
        featureId: document.objectIds.idFor(s.metamodels.featureName),
        eventType: 'SET',
        value: { primitive: 'renamed' },
      },
      document
    );

    expect(response).toMatchObject({
      type: 'typemf/applyEditError',
      message:
        "Cannot change 'name' of this Feature: It belongs to 'variability.uvl', which this editor does not save.",
    });
    expect(document.objectIds.objectFor(targetId!)!.eGet(s.metamodels.featureName)).toBe('constructive');
  });

  it('are read-only in the webview, which relays no change to them', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive']);
    const { document, mapping } = await openDocument(s);
    const webview = openInWebview(document);

    const webviewMapping = await webview.load(document.objectIds.idFor(mapping));
    const features = webviewMapping.eClass().getEStructuralFeature('variability')!;
    const [proxy] = [...(webviewMapping.eGet(features) as EList<EObject>)];
    const target = await webview.resourceSet.resolve(proxy!);
    target.eSet(target.eClass().getEStructuralFeature('name')!, 'renamed');
    await Promise.resolve();

    expect(webview.registry.readOnlyReasonFor(webviewMapping)).toBeUndefined();
    expect(webview.registry.readOnlyReasonFor(target)).toBe(
      "It belongs to 'variability.uvl', which this editor does not save."
    );
    expect(webview.sent.filter(isApplyEditRequest)).toEqual([]);
  });
});

describe('references into files the editor has a reader for', () => {
  it('sends the resolved targets to the webview', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive', 'variability.uvl#local_search']);
    const { document, mapping } = await openDocument(s);

    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));

    const targets = (snapshot.references.variability as string[]).map((id) => document.objectIds.objectFor(id)!);
    expect(targets.map((t) => t.eIsProxy())).toEqual([false, false]);
    expect(targets.map((t) => t.eGet(s.metamodels.featureName))).toEqual(['constructive', 'local_search']);
    expect(targets[0]!.eResource()?.getURI().toString()).toBe('file:///models/variability.uvl');
  });

  it('saves only the document, with its references unchanged, though a read-only file was loaded', async () => {
    const s = setup({ withUvlReader: true });
    const original = await writeMappingDocument(s, ['variability.uvl#constructive'], 'variability.uvl#local_search');
    const { document, mapping } = await openDocument(s);
    await snapshotOf(document, document.objectIds.idFor(mapping));

    await document.resource.save();

    expect(s.files.written).toEqual([DOCUMENT.toString()]);
    expect(s.files.files.get(DOCUMENT.toString())).toBe(original);
  });

  it('saves references as they were read, which replacing the resolved proxies would rewrite', async () => {
    const s = setup({ withUvlReader: true });
    const original = await writeMappingDocument(s, ['variability.uvl#@0'], 'variability.uvl#@1');
    const { document, mapping } = await openDocument(s);
    await snapshotOf(document, document.objectIds.idFor(mapping));

    await document.resource.save();
    expect(s.files.files.get(DOCUMENT.toString())).toBe(original);

    // What the editor avoids: replaced proxies are written as their targets' current URIs.
    expect(await document.resource.getResourceSet()!.resolveAll(document.resource)).toEqual([]);
    await document.resource.save();
    expect(s.files.files.get(DOCUMENT.toString())).toBe(
      original.replace('variability.uvl#@0', 'variability.uvl#constructive').replace('#@1', '#local_search')
    );
  });

  it('removes a reference the webview names by its resolved target', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive', 'variability.uvl#local_search']);
    const { document, mapping } = await openDocument(s);
    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [firstTargetId] = snapshot.references.variability as string[];

    const response = handleApplyEditRequest(
      {
        type: 'typemf/applyEdit',
        requestId: 'e1',
        objectId: document.objectIds.idFor(mapping),
        featureId: document.objectIds.idFor(s.metamodels.features),
        eventType: 'REMOVE',
        value: { ref: firstTargetId! },
        position: 0,
      },
      document
    );

    expect(response.type).toBe('typemf/applyEditResult');
    const remaining = [...(mapping.eGet(s.metamodels.features) as EList<EObject>)];
    expect(remaining).toHaveLength(1);
    expect(document.proxies.targetOf(remaining[0]!).eGet(s.metamodels.featureName)).toBe('local_search');
  });

  it('removes the reference at its position only if it resolves to the target the webview names', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive', 'variability.uvl#local_search']);
    const { document, mapping } = await openDocument(s);
    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [firstTargetId, secondTargetId] = snapshot.references.variability as string[];
    const remove = (targetId: string, position: number) =>
      handleApplyEditRequest(
        {
          type: 'typemf/applyEdit',
          requestId: 'e1',
          objectId: document.objectIds.idFor(mapping),
          featureId: document.objectIds.idFor(s.metamodels.features),
          eventType: 'REMOVE',
          value: { ref: targetId },
          position,
        },
        document
      );
    const features = mapping.eGet(s.metamodels.features) as EList<EObject>;

    expect(remove(firstTargetId!, 1).type).toBe('typemf/applyEditError');
    expect(features.size()).toBe(2);

    expect(remove(secondTargetId!, 1).type).toBe('typemf/applyEditResult');
    expect(features.size()).toBe(1);
    expect(document.proxies.targetOf(features.get(0)).eGet(s.metamodels.featureName)).toBe('constructive');
  });

  it('replaces the reference at its position only if it resolves to the target the webview names', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['variability.uvl#constructive'], 'variability.uvl#local_search');
    const { document, mapping } = await openDocument(s);
    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [listedId] = snapshot.references.variability as string[];
    const mainId = snapshot.references.main as string;
    const replace = (oldId: string) =>
      handleApplyEditRequest(
        {
          type: 'typemf/applyEdit',
          requestId: 'e1',
          objectId: document.objectIds.idFor(mapping),
          featureId: document.objectIds.idFor(s.metamodels.features),
          eventType: 'SET',
          value: { ref: mainId },
          oldValue: { ref: oldId },
          position: 0,
        },
        document
      );
    const features = mapping.eGet(s.metamodels.features) as EList<EObject>;

    expect(replace(mainId).type).toBe('typemf/applyEditError');
    expect(features.get(0).eIsProxy()).toBe(true);

    expect(replace(listedId!).type).toBe('typemf/applyEditResult');
    expect(features.size()).toBe(1);
    expect(document.proxies.targetOf(features.get(0)).eGet(s.metamodels.featureName)).toBe('local_search');
  });
});

describe('references the editor cannot resolve', () => {
  it('opens the document and reports a missing reader with the reference as written', async () => {
    const s = setup({ withUvlReader: false });
    await writeMappingDocument(s, ['variability.uvl#constructive']);
    const { document, mapping } = await openDocument(s);

    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [proxyId] = snapshot.references.variability as string[];
    const target = await snapshotOf(document, proxyId!);

    expect(target.unresolved).toEqual({
      uri: 'variability.uvl#constructive',
      reason: "No reader is registered for '.uvl' files.",
    });
  });

  it('reports a file that cannot be loaded, and one the fragment matches nothing in', async () => {
    const s = setup({ withUvlReader: true });
    await writeMappingDocument(s, ['missing.uvl#constructive', 'variability.uvl#no_such_feature']);
    const { document, mapping } = await openDocument(s);

    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [missingId, unknownId] = snapshot.references.variability as string[];

    expect((await snapshotOf(document, missingId!)).unresolved).toEqual({
      uri: 'missing.uvl#constructive',
      reason: 'File not found: file:///models/missing.uvl',
    });
    const unknown = (await snapshotOf(document, unknownId!)).unresolved;
    expect(unknown?.uri).toBe('variability.uvl#no_such_feature');
    expect(unknown?.reason).toContain("fragment 'no_such_feature' did not match");
  });

  it('reports a reference into the document itself by its fragment, or by the file name without one', async () => {
    const s = setup({ withUvlReader: false });
    await writeMappingDocument(s, ['mapping.json#/9', 'mapping.json']);
    const { document, mapping } = await openDocument(s);

    const snapshot = await snapshotOf(document, document.objectIds.idFor(mapping));
    const [fragmentId, fileId] = snapshot.references.variability as string[];

    expect((await snapshotOf(document, fragmentId!)).unresolved?.uri).toBe('#/9');
    expect((await snapshotOf(document, fileId!)).unresolved?.uri).toBe('mapping.json');
  });

  it('saves unresolved references exactly as they were read', async () => {
    const s = setup({ withUvlReader: false });
    const original = await writeMappingDocument(s, ['variability.uvl#constructive'], 'other.uvl#x');
    const { document, mapping } = await openDocument(s);
    await snapshotOf(document, document.objectIds.idFor(mapping));

    await document.resource.save();

    expect(s.files.written).toEqual([DOCUMENT.toString()]);
    expect(s.files.files.get(DOCUMENT.toString())).toBe(original);
    expect(original).toContain('variability.uvl#constructive');
    expect(original).toContain('other.uvl#x');
  });

  it('shows an unresolved reference in the webview as a placeholder with its URI', async () => {
    const s = setup({ withUvlReader: false });
    await writeMappingDocument(s, [], 'variability.uvl#constructive');
    const { document, mapping } = await openDocument(s);

    const registry = new WebviewObjectRegistry();
    const webviewResourceSet = new ResourceSetImpl();
    registerHostProtocol(webviewResourceSet.getResourceFactoryRegistry(), registry);
    webviewResourceSet.getUriConverterRegistry().register({
      canHandle: (uri) => uri.getScheme() === 'typemf-host',
      readBinary: async (uri) =>
        new TextEncoder().encode(JSON.stringify(await snapshotOf(document, uri.getPath().replace(/^\//, '')))),
      writeBinary: async () => {},
      exists: async () => true,
    });

    const webviewMapping = (await webviewResourceSet.getResource(uriForId(document.objectIds.idFor(mapping)), true))!
      .getContents()
      .get(0);
    const mainFeature = webviewMapping.eClass().getEStructuralFeature('main')!;
    const placeholder = await webviewResourceSet.resolve(webviewMapping.eGet(mainFeature) as EObject);

    expect(registry.unresolvedFor(placeholder)).toEqual({
      uri: 'variability.uvl#constructive',
      reason: "No reader is registered for '.uvl' files.",
    });
    expect(registry.hostIdFor(placeholder)).toBe(document.objectIds.idFor(mapping.eGet(s.metamodels.main) as EObject));
  });
});
