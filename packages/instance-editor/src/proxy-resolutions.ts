import { EList, EObject, EPackageRegistry, getProxyURI, isEReference, ResourceSet, URI } from '@typemf/core';
import { loadReferencedFile } from './load-referenced-file.js';
import { wellKnownEcoreId } from './well-known-ecore-id.js';

/** A reference into another file that could not be resolved, as the editor shows it. */
export interface UnresolvedReference {
  /** The reference's URI, relative to the document where possible (`other.uvl#x`); for one into
   *  the document itself its `#fragment`, or the document's file name when it has no fragment. */
  uri: string;
  /** Why it could not be resolved. */
  reason: string;
}

type Resolution = { target: EObject } | { unresolved: UnresolvedReference };

/**
 * Resolves the proxies a document's references hold - references into other files - for showing
 * them, without changing the document: the proxies stay in place, so saving writes each reference
 * exactly as it was read, whether or not its target could be loaded. Every proxy is tried once; a
 * target that cannot be loaded (no reader for its file type, a missing file, an unknown fragment)
 * is remembered as unresolved, and the rest of the document is unaffected.
 *
 * Targets are loaded into the document's own resource set, which only ever saves the document
 * itself, with the packages they need taken from `shared`, the runtime's registry (see
 * loadReferencedFile).
 */
export class ProxyResolutions {
  private readonly resolutions = new WeakMap<EObject, Resolution>();
  private readonly pending = new WeakMap<EObject, Promise<void>>();

  /** `documentURI()` is the document's current URI, which a "Save As" changes. */
  constructor(
    private readonly resourceSet: ResourceSet,
    private readonly documentURI: () => URI,
    private readonly shared?: EPackageRegistry
  ) {}

  /** Tries to resolve every proxy that `obj` itself is or its references hold. */
  async resolveReferencesOf(obj: EObject): Promise<void> {
    const proxies: EObject[] = [];
    if (isResolvable(obj)) proxies.push(obj);
    for (const feature of obj.eClass().getEAllStructuralFeatures()) {
      if (!isEReference(feature)) continue;
      const value = obj.eGet(feature);
      const values = feature.isMany() ? (value as EList<EObject>).toArray() : value === undefined ? [] : [value];
      for (const item of values) if (isResolvable(item as EObject)) proxies.push(item as EObject);
    }
    await Promise.all(proxies.map((proxy) => this.resolve(proxy)));
  }

  /** The object `value` stands for: its target if it is a resolved proxy, otherwise itself. */
  targetOf(value: EObject): EObject {
    const resolution = this.resolutions.get(value);
    return resolution && 'target' in resolution ? resolution.target : value;
  }

  /** Why `proxy` could not be resolved, or undefined if it is not a proxy that failed to. */
  unresolvedReferenceOf(proxy: EObject): UnresolvedReference | undefined {
    const resolution = this.resolutions.get(proxy);
    return resolution && 'unresolved' in resolution ? resolution.unresolved : undefined;
  }

  /** The proxy among `values` that resolved to `target`, if any. */
  proxyResolvingTo(values: Iterable<EObject>, target: EObject): EObject | undefined {
    for (const value of values) {
      if (value !== target && this.targetOf(value) === target) return value;
    }
    return undefined;
  }

  private resolve(proxy: EObject): Promise<void> {
    if (this.resolutions.has(proxy)) return Promise.resolve();
    let pending = this.pending.get(proxy);
    if (!pending) {
      pending = this.attempt(proxy).finally(() => this.pending.delete(proxy));
      this.pending.set(proxy, pending);
    }
    return pending;
  }

  private async attempt(proxy: EObject): Promise<void> {
    try {
      const proxyURI = getProxyURI(proxy);
      if (proxyURI) await this.prepareTarget(proxyURI.trimFragment());
      this.resolutions.set(proxy, { target: await this.resourceSet.resolve(proxy) });
    } catch (err) {
      this.resolutions.set(proxy, { unresolved: this.describeFailure(proxy, err as Error) });
    }
  }

  /** Makes the package or file `fileURI` names available to resolve(): a package the runtime
   *  provides is registered for the document, a file is loaded. */
  private async prepareTarget(fileURI: URI): Promise<void> {
    const registry = this.resourceSet.getPackageRegistry();
    if (registry.getPackage(fileURI.toString())) return;
    const provided = this.shared?.getPackage(fileURI.toString());
    if (provided) registry.register(provided);
    else await loadReferencedFile(this.resourceSet, fileURI, this.shared);
  }

  private describeFailure(proxy: EObject, err: Error): UnresolvedReference {
    const proxyURI = getProxyURI(proxy);
    if (!proxyURI) return { uri: '(unknown)', reason: err.message };
    // A reference into the document itself is only its fragment, or empty without one: then the
    // file name.
    const uri = proxyURI.deresolve(this.documentURI()).toString() || (proxyURI.getPath().split('/').pop() ?? '');
    const fileURI = proxyURI.trimFragment();
    const extension = fileURI.getFileExtension();
    const isPackage = this.resourceSet.getPackageRegistry().containsPackage(fileURI.toString());
    if (!isPackage && !this.resourceSet.getResourceFactoryRegistry().getFactory(fileURI)) {
      return {
        uri,
        reason: extension
          ? `No reader is registered for '.${extension}' files.`
          : `No reader is registered for '${fileURI.toString()}'.`,
      };
    }
    return { uri, reason: err.message };
  }
}

/** A proxy this class resolves: Ecore's own elements are known on both sides without loading. */
function isResolvable(value: EObject | undefined): value is EObject {
  return !!value && typeof value.eIsProxy === 'function' && value.eIsProxy() && !wellKnownEcoreId(value);
}
