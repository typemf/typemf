import { EClass, EClassifier, EClassifierImpl, EOperationImpl, EPackage, EStructuralFeatureImpl } from '@typemf/core';

/**
 * Assigns classifierID/featureID/operationID freshly, in declaration order, mutating the classifiers,
 * features and operations directly, as EMF does (implementation details of the generated code,
 * recomputed on every build; the file formats address by name, never by ID).
 *
 * A feature's ID is its index in its declaring class's getEAllStructuralFeatures() (inherited
 * features first), an operation's its index in that class's getEAllOperations(), as EMF's
 * EClassImpl sets them. In a subclass the index can differ: a feature of a second supertype comes
 * after the features of the first. Generated code therefore dispatches on the ID in the object's
 * class (`EClass.getFeatureID()`), not on this one.
 */
export function assignFreshIds(pkg: EPackage): void {
  let classifierId = 0;
  for (const classifier of pkg.getEClassifiers()) {
    // classifierID/featureID/operationID are deliberately impl-only - not on the public interfaces at
    // all, matching real EMF's own design (see EStructuralFeature.getContainerClass()'s doc comment
    // for the fullest version of this reasoning). assignFreshIds() IS the legitimate "set once during
    // bootstrap" caller these setters exist for, so casting to the concrete impl here is correct, not
    // a workaround.
    (classifier as EClassifierImpl).setClassifierID(classifierId++);
  }
  for (const classifier of pkg.getEClassifiers()) {
    if (!isEClass(classifier)) continue;
    // No recomputeAllLists() call needed anymore - generated get-bodied features cache automatically
    // (see EObjectImpl.getModelGeneration()), unlike hand-written core's old manual-recompute pattern
    // this used to rely on.
    const allFeatures = classifier.getEAllStructuralFeatures();
    for (const feature of classifier.getEStructuralFeatures()) {
      (feature as EStructuralFeatureImpl).setFeatureID(allFeatures.indexOf(feature));
    }
    const allOperations = classifier.getEAllOperations();
    for (const op of classifier.getEOperations()) {
      (op as EOperationImpl).setOperationID(allOperations.indexOf(op));
    }
  }
}

function isEClass(classifier: EClassifier): classifier is EClass {
  return 'getEStructuralFeatures' in classifier;
}
