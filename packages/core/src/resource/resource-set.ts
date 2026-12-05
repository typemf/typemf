import { EObject } from '../metamodel/types/EObject.js';
import { EReference } from '../metamodel/types/EReference.js';
import { EStructuralFeature } from '../metamodel/types/EStructuralFeature.js';
import { EPackageRegistry } from '../registry/epackage-registry.js';
import { Resource } from './resource.js';
import { ResourceFactoryRegistry } from './resource-factory-registry.js';
import { URI } from './uri.js';
import { UriConverterRegistry } from './uri-converter-registry.js';

/** A proxy that {@link ResourceSet.resolveAll} left in place, and why. */
export interface UnresolvedProxy {
  /** The object whose reference holds the proxy. */
  readonly holder: EObject;
  /** The reference that holds it. */
  readonly feature: EReference;
  /** The proxy, still in place. */
  readonly proxy: EObject;
  /**
   * Why it was not replaced: its document could not be loaded, has no object at the fragment, the
   * object is not of the reference's type, or the reference is a containment (not supported).
   */
  readonly error: Error;
}

/**
 * A group of resources that can reference each other, with the registries used to load them, as
 * EMF's `ResourceSet`. There is no global package registry; each set has its own.
 */
export interface ResourceSet {
  /** The packages used to interpret loaded documents. */
  getPackageRegistry(): EPackageRegistry;

  /** The factories that create a resource for a URI. */
  getResourceFactoryRegistry(): ResourceFactoryRegistry;

  /** The converters that read and write the bytes behind a URI. */
  getUriConverterRegistry(): UriConverterRegistry;

  /** A copy of the list of resources in this set. */
  getResources(): Resource[];

  /**
   * Creates an unloaded resource for `uri` with the matching factory and adds it to this set.
   *
   * @throws Error if no factory is registered for `uri`.
   */
  createResource(uri: URI): Resource;

  /**
   * The resource in this set whose URI equals `uri` without its fragment. With `loadOnDemand`,
   * a missing resource is created, and an unloaded one is loaded.
   *
   * @returns `undefined` if there is no such resource and `loadOnDemand` is false.
   */
  getResource(uri: URI, loadOnDemand: boolean): Promise<Resource | undefined>;

  /** Removes `resource` from this set; its contents are left as they are. */
  removeResource(resource: Resource): void;

  /**
   * The object a proxy stands for, loading its document if necessary. A proxy URI naming a
   * registered package resolves against that package without loading anything. Returns `proxy`
   * itself if it is not a proxy. Does not replace the proxy where it is referenced, so saving
   * still writes the proxy's URI; {@link resolveFeature} and {@link resolveAll} replace it.
   *
   * @throws Error if the document cannot be loaded or contains no object at the URI's fragment.
   */
  resolve(proxy: EObject): Promise<EObject>;

  /**
   * Replaces the proxies that reference `feature` of `container` holds with the objects they stand
   * for, loading their documents as needed, and returns the feature's value afterwards. Each
   * replacement notifies `RESOLVE` (with the position in a many-valued feature) and changes
   * nothing else: no containment, no opposite reference, no `SET`/`ADD`/`REMOVE`. A saved
   * reference then names its target's current location instead of the URI it was read with. An
   * attribute, a derived reference, a reference with `resolveProxies` false (which EMF never
   * resolves either) and a reference without proxies are returned unchanged.
   *
   * @throws Error, after replacing every proxy it could, if a proxy cannot be resolved (as
   *   {@link resolve}), stands for an object of another type than the reference's, or is held by a
   *   containment reference (not supported); such proxies stay in place.
   */
  resolveFeature(container: EObject, feature: EStructuralFeature): Promise<unknown>;

  /**
   * Replaces every proxy held by the references of `target` and its contents (of every root of a
   * resource) as {@link resolveFeature} does, loading the documents they need, as EMF's
   * `EcoreUtil.resolveAll`. Derived references and references with `resolveProxies` false are
   * skipped. A proxy that cannot be replaced stays in place, unlike in EMF also one held by a
   * containment reference.
   *
   * @returns the proxies left in place, with the reason; empty if every one was replaced.
   */
  resolveAll(target: Resource | EObject): Promise<UnresolvedProxy[]>;
}
