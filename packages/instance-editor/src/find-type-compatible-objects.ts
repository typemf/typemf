import { EClass, EObject, EPackage, isEClassifier, isEOperation, isEStructuralFeature, Resource } from '@typemf/core';
import { ObjectIdMap } from './object-id-map.js';

/**
 * Every object reachable from one of roots (each root itself, plus every descendant via
 * eAllContents()) that is an instance of targetType or one of its subtypes; for Ecore's EObject,
 * every object, as EMF.Edit's ItemPropertyDescriptor.getReachableObjectsOfType.
 */
function typeCompatibleObjects(roots: Iterable<EObject>, targetType: EClass): EObject[] {
  const candidates: EObject[] = [];
  for (const root of roots) {
    if (targetType.isInstance(root)) candidates.push(root);
    for (const obj of root.eAllContents()) {
      if (targetType.isInstance(obj)) candidates.push(obj);
    }
  }
  return candidates;
}

/**
 * Shared between handleReferenceCandidatesRequest (searching the current document) and
 * browseExternalReferenceCandidates (searching a picked, external file) - both needed the exact
 * same walk, just over a different resource.
 */
export function findTypeCompatibleObjects(resource: Resource, targetType: EClass, objectIds: ObjectIdMap): string[] {
  return typeCompatibleObjects(resource.getContents(), targetType).map((obj) => objectIds.idFor(obj));
}

/**
 * Same walk as findTypeCompatibleObjects, rooted at a registered EPackage instead of a loaded
 * Resource's contents - its classifiers (and their own declared features/operations) are
 * ordinary contained EObjects, so the same eAllContents() walk applies directly.
 *
 * Of a package without a resource, such as Ecore, only classifiers, features and operations: a
 * reference to any other object of it, such as a parameter, could not be saved (see the XMI
 * serializer's ecoreOwnFragmentPath).
 */
export function findTypeCompatibleObjectsInPackage(
  pkg: EPackage,
  targetType: EClass,
  objectIds: ObjectIdMap
): string[] {
  return typeCompatibleObjects([pkg], targetType)
    .filter((obj) => pkg.eResource() || isEClassifier(obj) || isEStructuralFeature(obj) || isEOperation(obj))
    .map((obj) => objectIds.idFor(obj));
}
