import { EClassifierImpl } from '../impl/EClassifierImpl.js';
import { EOperationImpl } from '../impl/EOperationImpl.js';
import { EStructuralFeatureImpl } from '../impl/EStructuralFeatureImpl.js';
import { EPackage } from '../types/EPackage.js';
import { isEClass } from './EcoreTypeGuards.js';

/**
 * Gives the classifiers of `pkg` and their features and operations their IDs, as EMF computes them: a
 * classifier's is its position in the package, a feature's its index in its class's
 * `getEAllStructuralFeatures()` (inherited features first), an operation's its index in
 * `getEAllOperations()`. In a subclass the index can differ: a feature of a second supertype comes
 * after those of the first (see `EClass.getFeatureID()`).
 */
export function assignFreshIds(pkg: EPackage): void {
  let classifierId = 0;
  for (const classifier of pkg.getEClassifiers()) {
    (classifier as EClassifierImpl).setClassifierID(classifierId++);
    if (!isEClass(classifier)) continue;
    const allFeatures = classifier.getEAllStructuralFeatures();
    for (const feature of classifier.getEStructuralFeatures()) {
      (feature as EStructuralFeatureImpl).setFeatureID(allFeatures.indexOf(feature));
    }
    const allOperations = classifier.getEAllOperations();
    for (const operation of classifier.getEOperations()) {
      (operation as EOperationImpl).setOperationID(allOperations.indexOf(operation));
    }
  }
}
