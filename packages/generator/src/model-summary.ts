import { EClassifier, EcorePackageImpl, EPackage, isEClass, isEDataType, isEEnum } from '@typemf/core';
import { implementedClasses, isEcoreEObject } from './typescript-filters.js';

/** What the options `package-imports` and `type-imports` of the typescript template set are about. */
export interface ModelSummary {
  name: string;
  nsURI: string;
  /**
   * The nsURIs of the other packages the model refers to, except Ecore: those of its types, of every
   * supertype (also indirect ones, whose classes the generated code names) and of the types of the
   * features and operations it mixes in from later supertypes.
   */
  referencedPackages: string[];
  /** The data types the model declares or uses, as `<nsURI>#<name>` - the keys of `type-imports`. Enums are left out. */
  dataTypes: string[];
}

export function summarizeModel(pkg: EPackage): ModelSummary {
  const ecoreNsURI = EcorePackageImpl.eINSTANCE.getNsURI();
  const referencedPackages = new Set<string>();
  const dataTypes = new Set<string>();

  const isInside = (classifier: EClassifier): boolean => {
    for (let owner = classifier.getEPackage(); owner; owner = owner.getESuperPackage()) {
      if (owner === pkg) return true;
    }
    return false;
  };

  const note = (classifier: EClassifier | undefined): void => {
    if (!classifier) return;
    const nsURI = classifier.getEPackage()?.getNsURI();
    if (!nsURI) return;
    if (!isInside(classifier) && nsURI !== ecoreNsURI) referencedPackages.add(nsURI);
    if (isEDataType(classifier) && !isEEnum(classifier)) dataTypes.add(`${nsURI}#${classifier.getName()}`);
  };

  const visit = (current: EPackage): void => {
    for (const classifier of current.getEClassifiers()) {
      note(classifier);
      if (!isEClass(classifier)) continue;
      for (const superType of classifier.getEAllSuperTypes()) note(superType);
      // Its own features and operations, and those it implements for a later supertype (#36).
      for (const implemented of implementedClasses(classifier)) {
        if (isEcoreEObject(implemented)) continue; // implemented by EObjectImpl
        for (const feature of implemented.getEStructuralFeatures()) note(feature.getEType());
        for (const operation of implemented.getEOperations()) {
          note(operation.getEType());
          for (const parameter of operation.getEParameters()) note(parameter.getEType());
        }
      }
    }
    for (const sub of current.getESubpackages()) visit(sub);
  };
  visit(pkg);

  return {
    name: pkg.getName() ?? '',
    nsURI: pkg.getNsURI() ?? '',
    referencedPackages: [...referencedPackages].sort(),
    dataTypes: [...dataTypes].sort(),
  };
}
