import {
  EcorePackageImpl,
  EObject,
  EObjectSerializer,
  EPackageImpl,
  EPackageRegistryImpl,
  ResourceImpl,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { loadReferencedFile } from '../load-referenced-file.js';

void EcorePackageImpl.eINSTANCE;

const NS = 'http://example.com/variability';
const FILE = URI.parse('file:///models/variability.uvl');

function variabilityPackage(): EPackageImpl {
  const pkg = new EPackageImpl();
  pkg.setName('variability');
  pkg.setNsURI(NS);
  return pkg;
}

/** A resource set reading `.uvl` files; `peek` is the reader's peekReferencedNsURIs. */
function newResourceSet(peek: () => Promise<string[]>, files: Record<string, string> = { [FILE.toString()]: '' }) {
  const resourceSet = new ResourceSetImpl();
  const loads: string[] = [];
  const serializer: EObjectSerializer = {
    deserialize: async (_content, resource) => {
      loads.push(resource.getURI().toString());
      if (!resourceSet.getPackageRegistry().getPackage(NS)) throw new Error('variability package not registered');
      return [] as EObject[];
    },
    serialize: async () => {
      throw new Error('read-only');
    },
    peekReferencedNsURIs: peek,
  };
  resourceSet
    .getResourceFactoryRegistry()
    .registerForExtension('uvl', { createResource: (uri) => new ResourceImpl(uri, serializer) });
  resourceSet.getUriConverterRegistry().register({
    canHandle: (uri) => uri.getScheme() === 'file',
    readBinary: async (uri) => {
      const text = files[uri.toString()];
      if (text === undefined) throw new Error(`File not found: ${uri.toString()}`);
      return new TextEncoder().encode(text);
    },
    writeBinary: async () => {},
    exists: async (uri) => uri.toString() in files,
  });
  return { resourceSet, loads };
}

describe('loadReferencedFile', () => {
  it('registers the packages the file declares from the shared registry, then loads it', async () => {
    const { resourceSet, loads } = newResourceSet(async () => [NS]);
    const shared = new EPackageRegistryImpl();
    const pkg = variabilityPackage();
    shared.register(pkg);

    const resource = await loadReferencedFile(resourceSet, FILE.withFragment('constructive'), shared);

    expect(resource?.isLoaded()).toBe(true);
    expect(resource?.getURI().toString()).toBe(FILE.toString());
    expect(resourceSet.getPackageRegistry().getPackage(NS)).toBe(pkg);
    expect(loads).toEqual([FILE.toString()]);
  });

  it('reuses a file that is already loaded', async () => {
    const { resourceSet, loads } = newResourceSet(async () => []);
    resourceSet.getPackageRegistry().register(variabilityPackage());

    const first = await loadReferencedFile(resourceSet, FILE, undefined);
    const second = await loadReferencedFile(resourceSet, FILE, undefined);

    expect(second).toBe(first);
    expect(resourceSet.getResources()).toHaveLength(1);
    expect(loads).toHaveLength(1);
  });

  it('loads a file whose reader cannot list its packages', async () => {
    const { resourceSet } = newResourceSet(async () => {
      throw new Error('not supported');
    });
    resourceSet.getPackageRegistry().register(variabilityPackage());

    expect((await loadReferencedFile(resourceSet, FILE, undefined))?.isLoaded()).toBe(true);
  });

  it('asks for packages no registry has, and returns undefined if that is cancelled', async () => {
    const { resourceSet } = newResourceSet(async () => [NS]);
    const asked: string[][] = [];

    const cancelled = await loadReferencedFile(resourceSet, FILE, new EPackageRegistryImpl(), async (missing) => {
      asked.push(missing);
      return undefined;
    });

    expect(cancelled).toBeUndefined();
    expect(asked).toEqual([[NS]]);
    expect(resourceSet.getResources()).toHaveLength(0);

    const pkg = variabilityPackage();
    const loaded = await loadReferencedFile(resourceSet, FILE, undefined, async () => new Map([[NS, pkg]]));
    expect(loaded?.isLoaded()).toBe(true);
  });

  it('throws and leaves no resource behind when the file cannot be loaded', async () => {
    const { resourceSet } = newResourceSet(async () => [], {});

    await expect(loadReferencedFile(resourceSet, FILE, undefined)).rejects.toThrow('File not found');
    expect(resourceSet.getResources()).toHaveLength(0);
  });

  it('throws when no reader is registered for the file type', async () => {
    const { resourceSet } = newResourceSet(async () => []);

    await expect(loadReferencedFile(resourceSet, URI.parse('file:///models/a.unknown'), undefined)).rejects.toThrow(
      /No ResourceFactory registered/
    );
  });
});
