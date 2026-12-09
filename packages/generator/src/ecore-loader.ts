import {
  EClass,
  EObject,
  EPackage,
  EReference,
  isEAnnotation,
  isEClass,
  loadEPackage,
  Resource,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';
import { isEcoreClassifier } from './typescript-filters.js';

/**
 * Loads the package of the `.ecore` file at `ecoreFilePath`, with the files it refers to, ready for
 * `generate()`. Ecore's `EObject` is left out as a supertype: every generated class extends it.
 *
 * @throws Error if there is a problem with one of the files, or if they refer to each other in a cycle.
 */
export async function loadEcorePackage(ecoreFilePath: string): Promise<EPackage> {
  const resourceSet = new ResourceSetImpl();
  resourceSet.getUriConverterRegistry().register(new NodeFileUriConverter());
  registerXmiFormat(resourceSet.getResourceFactoryRegistry());

  const { ePackage, packages, problems } = await loadEPackage(resourceSet, URI.createFileURI(ecoreFilePath));
  if (problems.length > 0 || !ePackage) {
    throw new Error(
      `Cannot load '${ecoreFilePath}':\n` + problems.map((p) => `  - ${p.uri.toString()}: ${p.message}`).join('\n')
    );
  }
  const cycle = findCycle(ePackage.eResource()!, []);
  if (cycle) {
    const files = cycle.map((resource) => resource.getURI().toString()).join(' -> ');
    throw new Error(`Cyclic references between .ecore files are not supported: ${files}`);
  }
  for (const pkg of packages) {
    for (const classifier of pkg.getEClassifiers()) if (isEClass(classifier)) removeEObjectSuperType(classifier);
  }
  return ePackage;
}

function removeEObjectSuperType(eClass: EClass): void {
  for (const superType of eClass.getESuperTypes().toArray()) {
    if (isEcoreEObject(superType)) eClass.getESuperTypes().remove(superType);
  }
  for (const generic of eClass.getEGenericSuperTypes().toArray()) {
    if (isEcoreEObject(generic.getEClassifier())) eClass.getEGenericSuperTypes().remove(generic);
  }
}

function isEcoreEObject(obj: unknown): boolean {
  return isEClass(obj) && obj.getName() === 'EObject' && isEcoreClassifier(obj);
}

/** The first cycle of files that refer to each other, reached from `resource` by way of the files `path`. */
function findCycle(resource: Resource, path: Resource[], done = new Set<Resource>()): Resource[] | undefined {
  if (path.includes(resource)) return [...path.slice(path.indexOf(resource)), resource];
  if (done.has(resource)) return undefined;
  for (const other of filesReferredTo(resource)) {
    const cycle = findCycle(other, [...path, resource], done);
    if (cycle) return cycle;
  }
  done.add(resource);
  return undefined;
}

/** The other files that the objects of `resource` refer to, apart from its annotations. */
function filesReferredTo(resource: Resource): Set<Resource> {
  const files = new Set<Resource>();
  const visit = (object: EObject): void => {
    if (isEAnnotation(object)) return;
    for (const reference of object.eClass().getEAllReferences()) {
      if (reference.isContainment() || reference.isContainer() || reference.isDerived()) continue;
      for (const target of targetsOf(object, reference)) {
        const file = target.eResource();
        if (file && file !== resource && file.getResourceSet() === resource.getResourceSet()) files.add(file);
      }
    }
    for (const child of object.eContents()) visit(child);
  };
  for (const root of resource.getContents()) visit(root);
  return files;
}

function targetsOf(object: EObject, reference: EReference): EObject[] {
  const value = object.eGet(reference);
  if (reference.isMany()) return [...(value as Iterable<EObject>)];
  return value ? [value as EObject] : [];
}
