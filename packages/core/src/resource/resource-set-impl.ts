import { EPackage } from '../metamodel/types/EPackage.js';
import { EObject } from '../metamodel/types/EObject.js';
import { EStructuralFeature } from '../metamodel/types/EStructuralFeature.js';
import { EClassifier } from '../metamodel/types/EClassifier.js';
import { EReference } from '../metamodel/types/EReference.js';
import { BasicEList } from '../metamodel/impl/BasicEList.js';
import { EcorePackageImpl } from '../metamodel/impl/EcorePackageImpl.js';
import { EObjectImpl } from '../metamodel/impl/EObjectImpl.js';
import { isEClass, isENamedElement, isEReference } from '../metamodel/util/EcoreTypeGuards.js';
import { EPackageRegistry } from '../registry/epackage-registry.js';
import { EPackageRegistryImpl } from '../registry/epackage-registry-impl.js';
import { resolveFragment } from './eobject-address.js';
import { getProxyURI } from './proxy.js';
import { Resource } from './resource.js';
import { ResourceFactoryRegistry } from './resource-factory-registry.js';
import { ResourceFactoryRegistryImpl } from './resource-factory-registry-impl.js';
import { ResourceSet, UnresolvedProxy } from './resource-set.js';
import { URI } from './uri.js';
import { UriConverterRegistry } from './uri-converter-registry.js';
import { UriConverterRegistryImpl } from './uri-converter-registry-impl.js';

export class ResourceSetImpl implements ResourceSet {
  private readonly resources: Resource[] = [];

  constructor(
    private readonly packageRegistry: EPackageRegistry = new EPackageRegistryImpl(),
    private readonly resourceFactoryRegistry: ResourceFactoryRegistry = new ResourceFactoryRegistryImpl(),
    private readonly uriConverterRegistry: UriConverterRegistry = new UriConverterRegistryImpl()
  ) {}

  getPackageRegistry(): EPackageRegistry {
    return this.packageRegistry;
  }

  getResourceFactoryRegistry(): ResourceFactoryRegistry {
    return this.resourceFactoryRegistry;
  }

  getUriConverterRegistry(): UriConverterRegistry {
    return this.uriConverterRegistry;
  }

  getResources(): Resource[] {
    return [...this.resources];
  }

  createResource(uri: URI): Resource {
    const factory = this.resourceFactoryRegistry.getFactory(uri);
    if (!factory) {
      throw new Error(
        `No ResourceFactory registered for '${uri.toString()}' (extension '${uri.getFileExtension() ?? '<none>'}', ` +
          `scheme '${uri.getScheme()}'). Register one via getResourceFactoryRegistry().registerForExtension(...) ` +
          'or .registerForProtocol(...) first.'
      );
    }
    const resource = factory.createResource(uri);
    resource.eSetResourceSet(this);
    this.resources.push(resource);
    return resource;
  }

  async getResource(uri: URI, loadOnDemand: boolean): Promise<Resource | undefined> {
    const trimmed = uri.trimFragment();
    let resource = this.resources.find((r) => r.getURI().trimFragment().equals(trimmed));

    if (!resource) {
      if (!loadOnDemand) return undefined;
      resource = this.createResource(trimmed);
    }

    if (!resource.isLoaded() && loadOnDemand) {
      await resource.load();
    }

    return resource;
  }

  removeResource(resource: Resource): void {
    const index = this.resources.indexOf(resource);
    if (index === -1) return;
    this.resources.splice(index, 1);
    resource.eSetResourceSet(undefined);
  }

  async resolve(proxy: EObject): Promise<EObject> {
    if (!proxy.eIsProxy()) return proxy;
    const proxyURI = getProxyURI(proxy);
    if (!proxyURI) {
      throw new Error(
        `eIsProxy() is true but no proxy URI is on record for this ${proxy.eClass().getName()} - it was not created via createProxy().`
      );
    }
    const proxyLabel = `${proxy.eClass().getName()} (${proxyURI.toString()})`;

    // A registered package answers for its own nsURI instead of a document, as EMF's package
    // registry does; it is never loaded as a resource.
    const registeredPackage = this.packageRegistry.getPackage(proxyURI.trimFragment().toString());
    if (registeredPackage) {
      const fragment = proxyURI.getFragment();
      const resolved = fragment ? resolveAgainstPackage(registeredPackage, fragment) : undefined;
      if (!resolved) {
        throw new Error(
          `Could not resolve proxy '${proxyLabel}': fragment '${fragment ?? '<none>'}' did not match anything in ` +
            `the registered package '${registeredPackage.getNsURI() ?? '<no nsURI>'}'.`
        );
      }
      return resolved;
    }

    const targetResource = await this.getResource(proxyURI.trimFragment(), true);
    if (!targetResource) {
      throw new Error(`Could not resolve proxy '${proxyLabel}': its resource could not be loaded.`);
    }

    const fragment = proxyURI.getFragment();
    const roots = targetResource.getContents().toArray();
    const serializer = targetResource.getSerializer();
    // The fragment grammar of the target's format applies, whatever format refers to it.
    const resolver = serializer.resolveFragment?.bind(serializer) ?? resolveFragment;
    const found = fragment ? resolver(fragment, roots) : undefined;
    if (!found) {
      throw new Error(
        `Could not resolve proxy '${proxyLabel}': fragment '${fragment ?? '<none>'}' did not match any ` +
          `object in '${targetResource.getURI().toString()}'.`
      );
    }
    return found;
  }

  async resolveFeature(container: EObject, feature: EStructuralFeature): Promise<unknown> {
    if (!isEReference(feature) || !isReplaceable(feature)) return container.eGet(feature);
    const unresolved: UnresolvedProxy[] = [];
    await this.replaceProxies(container, feature, unresolved);
    if (unresolved.length === 1) throw unresolved[0]!.error;
    if (unresolved.length > 1) {
      throw new Error(
        `Could not resolve ${unresolved.length} proxies of '${feature.getName() ?? '<unnamed>'}': ` +
          unresolved.map((u) => u.error.message).join(' ')
      );
    }
    return container.eGet(feature);
  }

  async resolveAll(target: Resource | EObject): Promise<UnresolvedProxy[]> {
    const roots = isResource(target) ? target.getContents().toArray() : [target];
    const unresolved: UnresolvedProxy[] = [];
    for (const root of roots) {
      for (const obj of [root, ...root.eAllContents()]) {
        for (const feature of obj.eClass().getEAllStructuralFeatures()) {
          if (!isEReference(feature) || !isReplaceable(feature) || feature.isContainer()) continue;
          await this.replaceProxies(obj, feature, unresolved);
        }
      }
    }
    return unresolved;
  }

  /** Replaces each proxy `feature` of `holder` holds by its target; records those it cannot. */
  private async replaceProxies(holder: EObject, feature: EReference, unresolved: UnresolvedProxy[]): Promise<void> {
    if (!feature.isMany()) {
      const proxy = holder.eGet(feature);
      if (!isProxy(proxy)) return;
      const target = await this.targetOf(holder, feature, proxy, unresolved);
      // Resolving may have loaded documents; replace only if the feature still holds the proxy.
      if (!target || holder.eGet(feature) !== proxy) return;
      (holder as EObjectImpl).eBasicSetValue(feature, target);
      (holder as EObjectImpl).eDidResolve(feature, proxy, target, undefined);
      return;
    }
    const list = holder.eGet(feature);
    if (!(list instanceof BasicEList)) return;
    for (const proxy of list.toArray()) {
      if (!isProxy(proxy)) continue;
      const target = await this.targetOf(holder, feature, proxy, unresolved);
      const position = list.indexOf(proxy);
      if (!target || position === -1) continue;
      list.basicSet(position, target);
      (holder as EObjectImpl).eDidResolve(feature, proxy, target, position);
    }
  }

  /** The object `proxy` stands for, if it may replace the proxy in `feature`; records why not. */
  private async targetOf(
    holder: EObject,
    feature: EReference,
    proxy: EObject,
    unresolved: UnresolvedProxy[]
  ): Promise<EObject | undefined> {
    const fail = (error: Error) => {
      unresolved.push({ holder, feature, proxy, error });
      return undefined;
    };
    const label = `'${getProxyURI(proxy)?.toString() ?? '<no proxy URI>'}' in '${feature.getName() ?? '<unnamed>'}'`;
    if (feature.isContainment()) {
      return fail(new Error(`The proxy ${label} is held by a containment reference; these are not replaced.`));
    }
    let target: EObject;
    try {
      target = await this.resolve(proxy);
    } catch (err) {
      return fail(err as Error);
    }
    if (target.eIsProxy()) return fail(new Error(`The proxy ${label} resolved to another proxy.`));
    const type = feature.getEType();
    if (type && !type.eIsProxy() && !isEcoreEObject(type) && !type.isInstance(target)) {
      return fail(
        new Error(
          `The proxy ${label} stands for a ${target.eClass().getName() ?? '<unnamed>'}, not a ${type.getName() ?? '<unnamed>'}.`
        )
      );
    }
    return target;
  }
}

function isProxy(value: unknown): value is EObject {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as EObject).eIsProxy === 'function' &&
    (value as EObject).eIsProxy()
  );
}

function isResource(target: Resource | EObject): target is Resource {
  return typeof (target as EObject).eClass !== 'function';
}

/**
 * Whether proxies in `feature` are replaced: as in EMF, not in a reference with
 * `resolveProxies` false, and not in a derived one, which has no storage of its own (EMF reaches
 * the stored references behind it).
 */
function isReplaceable(feature: EReference): boolean {
  return feature.isResolveProxies() && !feature.isDerived();
}

/** Ecore's `EObject` class, of which every object is an instance, as in EMF. */
function isEcoreEObject(type: EClassifier): boolean {
  return type.getName() === 'EObject' && type.getEPackage()?.getNsURI() === EcorePackageImpl.eINSTANCE.getNsURI();
}

/**
 * The element of `pkg` that an EMF name path addresses: each segment names an element contained in
 * the previous one, as in `//Class`, `//Class/operation/parameter`, `//sub/Class` or
 * `//Enum/LITERAL`. A segment `name.n` is the element after n others with that name, as EMF writes
 * a repeated name such as an overloaded operation. A feature of a class can also be one it inherits.
 */
export function resolveAgainstPackage(pkg: EPackage, fragment: string): EObject | undefined {
  const segments = fragment
    .replace(/^\/+/, '')
    .split('/')
    .filter((s) => s.length > 0);
  if (segments.length === 0) return undefined;

  let current: EObject | undefined = pkg;
  for (const segment of segments) {
    const container: EObject = current;
    current =
      namedContent(container, segment) ?? (isEClass(container) ? container.getEStructuralFeature(segment) : undefined);
    if (!current) return undefined;
  }
  return current;
}

function namedContent(container: EObject, segment: string): EObject | undefined {
  const counted = /^(.*)\.(\d+)$/.exec(segment);
  return (
    (counted && nthNamedContent(container, counted[1]!, Number(counted[2]))) || nthNamedContent(container, segment, 0)
  );
}

function nthNamedContent(container: EObject, name: string, n: number): EObject | undefined {
  let remaining = n;
  for (const child of container.eContents()) {
    if (!isENamedElement(child) || child.getName() !== name) continue;
    if (remaining === 0) return child;
    remaining--;
  }
  return undefined;
}
