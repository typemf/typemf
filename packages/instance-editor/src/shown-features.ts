import { EClass, EStructuralFeature, isEReference } from '@typemf/core';

/**
 * The features the properties panel lists for an instance of `eClass`, sorted by name.
 *
 * A reference to the container is never listed, as in EMF's generated editors: the host does not
 * send it (see snapshotObject), and the containment end in the tree shows the relation. Derived
 * features are listed only with `showDerivedFeatures`; they are read-only in every case, so hiding
 * them is about clutter.
 */
export function shownFeatures(eClass: EClass, showDerivedFeatures: boolean): EStructuralFeature[] {
  return [...eClass.getEAllStructuralFeatures()]
    .filter((f) => !(isEReference(f) && f.isContainer()))
    .filter((f) => showDerivedFeatures || !f.isDerived())
    .sort((a, b) => (a.getName() ?? '').localeCompare(b.getName() ?? ''));
}
