import { DynamicEFactoryImpl } from '../metamodel/impl/DynamicEFactoryImpl.js';
import { EcorePackageImpl } from '../metamodel/impl/EcorePackageImpl.js';
import { EClassifier } from '../metamodel/types/EClassifier.js';
import { EGenericType } from '../metamodel/types/EGenericType.js';
import { EList } from '../metamodel/types/EList.js';
import { EObject } from '../metamodel/types/EObject.js';
import { EPackage } from '../metamodel/types/EPackage.js';
import { EReference } from '../metamodel/types/EReference.js';
import { ETypedElement } from '../metamodel/types/ETypedElement.js';
import { assignFreshIds } from '../metamodel/util/assign-ids.js';
import {
  isEAnnotation,
  isEClass,
  isEClassifier,
  isENamedElement,
  isEPackage,
  isETypedElement,
} from '../metamodel/util/EcoreTypeGuards.js';
import { EPackageRegistry } from '../registry/epackage-registry.js';
import { Diagnostic } from './diagnostic.js';
import { getProxyURI } from './proxy.js';
import { Resource } from './resource.js';
import { ResourceSet } from './resource-set.js';
import { URI } from './uri.js';

/** A problem found while a `.ecore` file was loaded. */
export interface EPackageProblem extends Diagnostic {
  /** The file the problem is in. */
  readonly uri: URI;
}

/** What {@link loadEPackage} found in a `.ecore` file. */
export interface LoadedEPackage {
  /** The package at the root of the file, or `undefined` if there is none. */
  readonly ePackage: EPackage | undefined;
  /** The package, its subpackages, and those of every `.ecore` file they refer to. */
  readonly packages: EPackage[];
  /** What is wrong with the files; the packages can be used as far as they were read. */
  readonly problems: EPackageProblem[];
}

/** What {@link loadEPackages} found in several `.ecore` files. */
export interface LoadedEPackages {
  /** The package at the root of each file, in the order of the URIs; `undefined` where there is none. */
  readonly ePackages: (EPackage | undefined)[];
  /** The packages, their subpackages, and those of every `.ecore` file they refer to. */
  readonly packages: EPackage[];
  /** What is wrong with the files; the packages can be used as far as they were read. */
  readonly problems: EPackageProblem[];
}

/**
 * Loads a `.ecore` file and makes its package ready for use: instances of its classes can be created,
 * loaded and saved at once.
 *
 * ```ts
 * const { ePackage, problems } = await loadEPackage(resourceSet, URI.createFileURI('/path/library.ecore'));
 * ```
 *
 * `resourceSet` brings the format (`registerXmiFormat` of `@typemf/xmi`) and the access to files.
 * Other `.ecore` files the package refers to are loaded too, also if they refer back to it. The packages
 * are registered in the package registry of `resourceSet`, except where it has one with the same
 * nsURI; such a registered package is left as it is, and references by that nsURI lead to it.
 *
 * Does not throw for a file that is missing or wrong: what is wrong is in `problems`.
 */
export async function loadEPackage(resourceSet: ResourceSet, uri: URI): Promise<LoadedEPackage> {
  const { ePackages, packages, problems } = await loadEPackages(resourceSet, [uri]);
  return { ePackage: ePackages[0], packages, problems };
}

/**
 * Loads several `.ecore` files as {@link loadEPackage} does. They can refer to each other by file or by
 * nsURI, in any order.
 */
export async function loadEPackages(resourceSet: ResourceSet, uris: readonly URI[]): Promise<LoadedEPackages> {
  const registry = resourceSet.getPackageRegistry();
  const ecore = EcorePackageImpl.eINSTANCE;
  if (!registry.containsPackage(ecore.getNsURI()!)) registry.register(ecore);

  const loader = new EPackageLoader(resourceSet);
  const ePackages: (EPackage | undefined)[] = [];
  // All files are read and registered before the first reference is resolved: it may be one by nsURI.
  for (const uri of uris) ePackages.push(await loader.read(uri));
  for (const pkg of loader.packages) registerIfFree(registry, pkg);
  await loader.resolveReferences();

  for (const pkg of loader.packages) {
    registerIfFree(registry, pkg);
    addGenericTypes(pkg);
    if (!pkg.getEFactoryInstance()) pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  }
  // Last, as the features of supertypes in other packages count.
  for (const pkg of loader.packages) assignFreshIds(pkg);
  return { ePackages, packages: loader.packages, problems: loader.problems };
}

class EPackageLoader {
  readonly packages: EPackage[] = [];
  readonly problems: EPackageProblem[] = [];
  /** The files read so far, with the package at the root. */
  private readonly files = new Map<Resource, EPackage | undefined>();
  /** The files that could not be read, by their URI. */
  private readonly unreadable = new Set<string>();

  constructor(private readonly resourceSet: ResourceSet) {}

  /** Reads the file at `uri` and returns the package at its root. */
  async read(uri: URI): Promise<EPackage | undefined> {
    const resource = await this.load(uri);
    return resource && this.add(resource);
  }

  /** Resolves the references of every file read, and reads the files they lead to. */
  async resolveReferences(): Promise<void> {
    // The map grows meanwhile: a file that is added is visited too.
    for (const [resource, root] of this.files) {
      if (!root) continue;
      for (const object of withoutAnnotations(root)) await this.resolveReferencesOf(object, resource);
    }
  }

  private async load(uri: URI, referrer?: Resource): Promise<Resource | undefined> {
    try {
      return await this.resourceSet.getResource(uri, true);
    } catch (err) {
      this.unreadable.add(uri.toString());
      const from = referrer ? ` (referred to by ${referrer.getURI().toString()})` : '';
      this.problems.push({ uri, message: `Cannot be read${from}: ${(err as Error).message}` });
      return undefined;
    }
  }

  private add(resource: Resource): EPackage | undefined {
    if (this.files.has(resource)) return this.files.get(resource);
    const uri = resource.getURI();
    for (const error of resource.getErrors()) this.problems.push({ uri, ...error });
    const root = resource.getContents().toArray()[0];
    const pkg = isEPackage(root) ? root : undefined;
    this.files.set(resource, pkg);
    if (pkg) this.packages.push(...withSubpackages(pkg));
    else if (root)
      this.problems.push({ uri, message: `The root is of the class ${root.eClass().getName()}, not EPackage.` });
    else if (resource.getErrors().length === 0) this.problems.push({ uri, message: 'The file is empty.' });
    return pkg;
  }

  private async resolveReferencesOf(holder: EObject, resource: Resource): Promise<void> {
    for (const feature of holder.eClass().getEAllReferences()) {
      if (feature.isContainment() || feature.isContainer() || feature.isDerived()) continue;
      // `eType` then is that of the generic type, whose own reference is resolved.
      if (isETypeOfGenericType(holder, feature)) continue;
      await this.resolveReference(holder, feature, resource);
      for (const target of valuesOf(holder, feature)) {
        const other = target.eIsProxy() ? undefined : target.eResource();
        if (other && other !== resource && other.getResourceSet() === this.resourceSet) this.add(other);
      }
    }
  }

  private async resolveReference(holder: EObject, feature: EReference, resource: Resource): Promise<void> {
    const proxies = valuesOf(holder, feature).filter((value) => value.eIsProxy());
    if (proxies.length === 0) return;
    for (const proxy of proxies) {
      const file = fileOf(proxy);
      if (!file || this.unreadable.has(file.toString())) continue;
      // A file that can't be read is reported once, not for each reference into it.
      if (!this.resourceSet.getPackageRegistry().containsPackage(file.toString())) await this.load(file, resource);
    }
    try {
      await this.resourceSet.resolveFeature(holder, feature);
    } catch (err) {
      const unreadable = (value: EObject) => this.unreadable.has(fileOf(value)?.toString() ?? '');
      const left = valuesOf(holder, feature).filter((value) => value.eIsProxy());
      const readable = left.filter((value) => !unreadable(value));
      if (readable.length === 0) return;
      let message = (err as Error).message;
      // A file that can't be read is reported once already: only the other proxies are a problem here.
      if (readable.length < left.length) {
        const reasons = await Promise.all(
          readable.map((proxy) =>
            this.resourceSet.resolve(proxy).then(
              () => undefined,
              (e: Error) => e.message
            )
          )
        );
        if (reasons.every((reason) => reason !== undefined)) message = reasons.join(' ');
      }
      const uri = resource.getURI();
      this.problems.push({ uri, message: `${labelOf(holder)}.${feature.getName()}: ${message}` });
    }
  }
}

function registerIfFree(registry: EPackageRegistry, pkg: EPackage): void {
  const nsURI = pkg.getNsURI();
  if (nsURI && !registry.containsPackage(nsURI)) registry.register(pkg);
}

/** Adds generic supertypes and exceptions to `eSuperTypes` and `eExceptions`, which EMF keeps in step (#38). */
function addGenericTypes(pkg: EPackage): void {
  for (const eClass of pkg.getEClassifiers()) {
    if (!isEClass(eClass)) continue;
    addClassifiers(eClass.getEGenericSuperTypes(), eClass.getESuperTypes(), isEClass);
    for (const operation of eClass.getEOperations())
      addClassifiers(operation.getEGenericExceptions(), operation.getEExceptions(), isEClassifier);
  }
}

function addClassifiers<T extends EClassifier>(
  genericTypes: EList<EGenericType>,
  classifiers: EList<T>,
  isT: (obj: unknown) => obj is T
): void {
  for (const genericType of genericTypes) {
    const classifier = genericType.getEClassifier();
    if (isT(classifier) && !classifier.eIsProxy()) classifiers.add(classifier);
  }
}

function withSubpackages(pkg: EPackage): EPackage[] {
  return [pkg, ...pkg.getESubpackages().toArray().flatMap(withSubpackages)];
}

/** `object` and its contents, without annotations: their references can lead anywhere, and nothing needs them. */
function* withoutAnnotations(object: EObject): Generator<EObject> {
  yield object;
  for (const child of object.eContents()) if (!isEAnnotation(child)) yield* withoutAnnotations(child);
}

function isETypeOfGenericType(holder: EObject, feature: EReference): boolean {
  return (
    feature === EcorePackageImpl.eINSTANCE.getETypedElement_EType() &&
    isETypedElement(holder) &&
    (holder as ETypedElement).getEGenericType() !== undefined
  );
}

function valuesOf(holder: EObject, feature: EReference): EObject[] {
  const value = holder.eGet(feature);
  if (feature.isMany()) return [...(value as Iterable<EObject>)];
  return value ? [value as EObject] : [];
}

function fileOf(proxy: EObject): URI | undefined {
  return getProxyURI(proxy)?.trimFragment();
}

/** The names of `object` and its containers up to the classifier, e.g. `Book.title`. */
function labelOf(object: EObject): string {
  const names: string[] = [];
  for (let o: EObject | undefined = object; o && !isEPackage(o); o = o.eContainer()) {
    if (isENamedElement(o)) names.unshift(o.getName() ?? '<unnamed>');
  }
  return names.join('.');
}
