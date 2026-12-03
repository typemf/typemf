import { EcorePackageImpl, EObjectSerializer, EPackageImpl, Resource, ResourceImpl, URI } from '@typemf/core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { registerManifestModules } from '../manifest-modules.js';
import { TypeMfRuntime } from '../typemf-runtime.js';

void EcorePackageImpl.eINSTANCE;

const NS_URI = 'https://acme.example/library';

function libraryPackage(): EPackageImpl {
  const pkg = new EPackageImpl();
  pkg.setName('library');
  pkg.setNsURI(NS_URI);
  return pkg;
}

function providerExtension(modules: unknown) {
  return { id: 'acme.library', extensionPath: '/ext/library', packageJSON: { typemf: { modules } } };
}

describe('registerManifestModules', () => {
  it('declares the module and registers a descriptor that loads it on first lookup', () => {
    const runtime = new TypeMfRuntime();
    const pkg = libraryPackage();
    const loaded: string[] = [];
    const extension = providerExtension({
      '@acme/library': { path: 'dist/library.cjs', version: '1.0.0', packages: { [NS_URI]: 'LibraryPackageImpl' } },
    });

    const problems = registerManifestModules(runtime, [extension], (path) => {
      loaded.push(path);
      return { LibraryPackageImpl: { eINSTANCE: pkg } };
    });

    expect(problems).toEqual([]);
    expect(runtime.packageRegistry.containsPackage(NS_URI)).toBe(true);
    expect(loaded).toEqual([]);
    expect(runtime.packageRegistry.getPackage(NS_URI)).toBe(pkg);
    expect(loaded).toEqual([join('/ext/library', 'dist/library.cjs')]);
    expect(runtime.requireModule('@acme/library', '^1.0.0')).toEqual({ LibraryPackageImpl: { eINSTANCE: pkg } });
  });

  it('reports invalid entries and nsURIs that are already registered', () => {
    const runtime = new TypeMfRuntime();
    runtime.packageRegistry.register(libraryPackage());
    const extension = providerExtension({
      '@acme/broken': { version: '1.0.0' },
      '@acme/library': { path: 'library.cjs', version: '1.0.0', packages: { [NS_URI]: 'LibraryPackageImpl' } },
    });

    const problems = registerManifestModules(runtime, [extension], () => ({}));

    expect(problems).toEqual([
      "acme.library: module '@acme/broken' needs a string 'path' and 'version'.",
      `acme.library: nsURI '${NS_URI}' of module '@acme/library' is already registered; keeping the existing registration.`,
    ]);
  });

  it('registers a reader for a file extension that loads the module when it first creates a resource', () => {
    const runtime = new TypeMfRuntime();
    const loaded: string[] = [];
    const created: string[] = [];
    class UvlResourceFactory {
      createResource(uri: URI): Resource {
        created.push(uri.toString());
        return new ResourceImpl(uri, {} as EObjectSerializer);
      }
    }
    const extension = providerExtension({
      '@acme/variability': {
        path: 'dist/variability.cjs',
        version: '1.0.0',
        resourceFactories: { uvl: 'UvlResourceFactory' },
      },
    });

    const problems = registerManifestModules(runtime, [extension], (path) => {
      loaded.push(path);
      return { UvlResourceFactory };
    });

    expect(problems).toEqual([]);
    expect(runtime.resourceFactoryRegistry.getFileExtensions()).toContain('uvl');
    expect(loaded).toEqual([]);

    const resourceSet = runtime.createResourceSet();
    resourceSet.createResource(URI.parse('file:///models/a.uvl'));
    resourceSet.createResource(URI.parse('file:///models/b.uvl'));

    expect(loaded).toEqual([join('/ext/library', 'dist/variability.cjs')]);
    expect(created).toEqual(['file:///models/a.uvl', 'file:///models/b.uvl']);
  });

  it('accepts a factory instance as the export, and an extension written with a dot', () => {
    const runtime = new TypeMfRuntime();
    const factory = { createResource: (uri: URI) => new ResourceImpl(uri, {} as EObjectSerializer) };
    const extension = providerExtension({
      '@acme/variability': { path: 'v.cjs', version: '1.0.0', resourceFactories: { '.uvl': 'uvlFactory' } },
    });
    registerManifestModules(runtime, [extension], () => ({ uvlFactory: factory }));

    const resource = runtime.createResourceSet().createResource(URI.parse('file:///a.uvl'));

    expect(resource.getURI().toString()).toBe('file:///a.uvl');
  });

  it('keeps the existing reader for an extension that already has one', () => {
    const runtime = new TypeMfRuntime();
    const jsonFactory = runtime.resourceFactoryRegistry.getFactory(URI.parse('file:///a.json'));
    const extension = providerExtension({
      '@acme/other': { path: 'o.cjs', version: '1.0.0', resourceFactories: { json: 'OtherFactory' } },
    });

    const problems = registerManifestModules(runtime, [extension], () => ({}));

    expect(problems).toEqual([
      "acme.library: a reader for '.json' files from module '@acme/other' is not registered, because one is already registered; keeping the existing one.",
    ]);
    expect(runtime.resourceFactoryRegistry.getFactory(URI.parse('file:///a.json'))).toBe(jsonFactory);
  });

  it('fails creating a resource when the export is not a ResourceFactory', () => {
    const runtime = new TypeMfRuntime();
    const extension = providerExtension({
      '@acme/variability': { path: 'v.cjs', version: '1.0.0', resourceFactories: { uvl: 'Wrong' } },
    });
    registerManifestModules(runtime, [extension], () => ({ Wrong: {} }));

    expect(() => runtime.createResourceSet().createResource(URI.parse('file:///a.uvl'))).toThrow(
      /Export 'Wrong' of module '@acme\/variability' is neither a ResourceFactory/
    );
  });

  it('fails the lookup when the export is not an EPackage', () => {
    const runtime = new TypeMfRuntime();
    const extension = providerExtension({
      '@acme/library': { path: 'library.cjs', version: '1.0.0', packages: { [NS_URI]: 'Wrong' } },
    });
    registerManifestModules(runtime, [extension], () => ({ Wrong: {} }));

    expect(() => runtime.packageRegistry.getPackage(NS_URI)).toThrow(/Export 'Wrong' of module '@acme\/library'/);
  });
});
