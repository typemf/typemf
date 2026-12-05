import {
  EAnnotationImpl,
  EObject,
  EObjectSerializer,
  EPackageImpl,
  Notification,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { HostObjectResource } from '../host-object-resource.js';

class EmptyUriConverter implements UriConverter {
  reads = 0;
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'typemf-host';
  }
  async readBinary(): Promise<Uint8Array> {
    this.reads++;
    return new Uint8Array();
  }
  async writeBinary(): Promise<void> {}
  async exists(): Promise<boolean> {
    return true;
  }
}

/** Returns `root` as the only object read, as SnapshotSerializer does. */
function serializerReturning(root: EObject): EObjectSerializer {
  return {
    deserialize: async () => [root],
    serialize: async () => new Uint8Array(),
    peekReferencedNsURIs: async () => [],
    resolveFragment: (_fragment, roots) => roots[0],
    computeFragment: () => '',
  };
}

function setUp(root: EObject) {
  const converter = new EmptyUriConverter();
  const resourceSet = new ResourceSetImpl();
  resourceSet.getUriConverterRegistry().register(converter);
  resourceSet.getResourceFactoryRegistry().registerForProtocol('typemf-host', {
    createResource: (uri) => new HostObjectResource(uri, serializerReturning(root)),
  });
  return { converter, resourceSet, uri: URI.parse('typemf-host:/1') };
}

describe('HostObjectResource', () => {
  it('leaves a loaded object in its container, without a notification', async () => {
    const pkg = new EPackageImpl();
    const annotation = new EAnnotationImpl();
    pkg.getEAnnotations().add(annotation);
    const notifications: Notification[] = [];
    pkg.onDidChange((n) => notifications.push(n));
    annotation.onDidChange((n) => notifications.push(n));
    const { resourceSet, uri } = setUp(annotation);

    const resource = await resourceSet.getResource(uri, true);

    expect(resource?.getContents().toArray()).toEqual([annotation]);
    expect(pkg.getEAnnotations().toArray()).toEqual([annotation]);
    expect(annotation.eContainer()).toBe(pkg);
    expect(notifications).toEqual([]);
  });

  it('shares one read between concurrent loads', async () => {
    const { converter, resourceSet, uri } = setUp(new EAnnotationImpl());
    const resource = resourceSet.createResource(uri);

    await Promise.all([resource.load(), resource.load()]);

    expect(converter.reads).toBe(1);
    expect(resource.isLoaded()).toBe(true);
  });

  it('is empty and not loaded after unload', async () => {
    const { resourceSet, uri } = setUp(new EAnnotationImpl());
    const resource = (await resourceSet.getResource(uri, true))!;

    resource.unload();

    expect(resource.getContents().isEmpty()).toBe(true);
    expect(resource.isLoaded()).toBe(false);
  });
});
