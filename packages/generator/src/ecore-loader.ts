import { EClass, EPackage, isEClass, loadEPackage, ResourceSetImpl, URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';
import { isEcoreClassifier } from './typescript-filters.js';

/**
 * Loads the package of the `.ecore` file at `ecoreFilePath`, with the files it refers to, ready for
 * `generate()`. Ecore's `EObject` is left out as a supertype: every generated class extends it.
 *
 * @throws Error if there is a problem with one of the files.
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
