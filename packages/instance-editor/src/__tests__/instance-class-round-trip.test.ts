import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataTypeImpl,
  EObject,
  EPackageImpl,
  ResourceSetImpl,
  UriConverter,
  URI,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { EditRelay } from '../edit-relay.js';
import { handleApplyEditRequest } from '../handle-apply-edit-request.js';
import { isApplyEditRequest } from '../host-message-protocol.js';
import { PostMessageTransport } from '../host-message-uri-converter.js';
import { ObjectIdMap } from '../object-id-map.js';
import { registerHostProtocol, uriForId } from '../snapshot-serializer.js';
import { snapshotObject } from '../snapshot-object.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

void EcorePackageImpl.eINSTANCE;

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

/** A package with data types of the user's known by their Java class (#110). */
function buildModel() {
  const pkg = new EPackageImpl();
  pkg.setName('p');
  pkg.setNsURI('http://example.org/p110');
  pkg.setNsPrefix('p');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const book = new EClassImpl();
  book.setName('Book');
  pkg.getEClassifiers().add(book);
  const attr = (name: string, typeName: string, instanceClassName: string) => {
    const type = new EDataTypeImpl();
    type.setName(typeName);
    type.setInstanceClassName(instanceClassName);
    pkg.getEClassifiers().add(type);
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(type);
    book.getEStructuralFeatures().add(a);
    return a;
  };
  const features = {
    pct: attr('pct', 'Percent', 'int'),
    flag: attr('flag', 'Flag', 'boolean'),
    lng: attr('lng', 'Lng', 'long'),
    ch: attr('ch', 'Ch', 'char'),
  };
  return { book, features };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('values of data types known by their Java class between host and webview (#110)', () => {
  it('reach the webview typed and come back typed', async () => {
    const { book, features: f } = buildModel();
    const hostBook = createInstanceOf(book);
    hostBook.eSet(f.pct, 5);
    hostBook.eSet(f.flag, true);
    hostBook.eSet(f.lng, 7n);
    hostBook.eSet(f.ch, 'A');

    const hostIds = new ObjectIdMap();
    hostIds.idFor(hostBook);
    const sent: unknown[] = [];
    const transport: PostMessageTransport = { postMessage: (m) => sent.push(m) };
    const editRelay = new EditRelay(transport);
    const webviewSet = new ResourceSetImpl();
    registerHostProtocol(webviewSet.getResourceFactoryRegistry(), new WebviewObjectRegistry(), editRelay);
    webviewSet.getUriConverterRegistry().register(new LiveHostUriConverter(hostIds));

    const resource = await webviewSet.getResource(uriForId(hostIds.idFor(hostBook)), true);
    const webviewBook = resource!.getContents().get(0) as EObject;
    const feature = (name: string) => webviewBook.eClass().getEStructuralFeature(name)!;
    expect(webviewBook.eGet(feature('pct'))).toBe(5);
    expect(webviewBook.eGet(feature('flag'))).toBe(true);
    expect(webviewBook.eGet(feature('lng'))).toBe(7n);
    expect(webviewBook.eGet(feature('ch'))).toBe('A');

    webviewBook.eSet(feature('pct'), 6);
    webviewBook.eSet(feature('flag'), false);
    webviewBook.eSet(feature('lng'), 8n);
    webviewBook.eSet(feature('ch'), '5');
    await flushMicrotasks();

    const requests = sent.filter(isApplyEditRequest);
    expect(requests).toHaveLength(4);
    for (const request of requests) {
      expect(handleApplyEditRequest(request, { objectIds: hostIds }).type).toBe('typemf/applyEditResult');
    }
    expect(hostBook.eGet(f.pct)).toBe(6);
    expect(hostBook.eGet(f.flag)).toBe(false);
    expect(hostBook.eGet(f.lng)).toBe(8n);
    expect(hostBook.eGet(f.ch)).toBe('5');
  });
});
