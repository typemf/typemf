import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { ENamedElement } from '@typemf/core';
import type nunjucks from 'nunjucks';
import { TemplateSet } from './template-set.js';
import { typescriptOptionsSchema } from './typescript-options-schema.js';
import { beginGeneration } from './generation-context.js';
import { importCollector, ImportLocation, locationOfPath } from './import-collector.js';
import {
  findUnresolvedCollisions,
  hasImplOnlySetter,
  implementedOperations,
  operationImplementations,
  redeclaredMembers,
} from './class-members.js';
import {
  argList,
  attributeDefault,
  beanGetterName,
  classFeatureID,
  classifierAccessor,
  concreteEClassesOf,
  detailsEntries,
  runtimeAnnotations,
  hasStoredManyValuedFeature,
  docComment,
  eClassesOf,
  ecoreEObjectOf,
  factoryClassName,
  featureAccessor,
  featureKey,
  findAccessorCollisions,
  findEClassByName,
  groupOperationsByName,
  idsName,
  implementedFeatures,
  isEClass,
  isEDataType,
  isEEnum,
  isEReference,
  isOptional,
  isClassifierDerived,
  isBookkeepingOperation,
  findInvalidDefaults,
  findInvalidNames,
  findReservedNames,
  findPackageClassCollisions,
  findUnnamedElements,
  findFeatureAnnotationProblems,
  caseName,
  featureRefExpr,
  implRef,
  otherPackageClass,
  otherPackageFeatureChecks,
  otherSuperTypePackages,
  switchClassesOf,
  typeName,
  typeRef,
  findUnregisteredGenericSuperTypes,
  metaclassAccessorCollision,
  metaclassAccessorCollisionTypeNames,
  optionalParamList,
  otherPackageClassifierExpr,
  otherPackageFeatureExpr,
  isPrimitiveValueType,
  jsString,
  mergedParamList,
  implementationBody,
  implementationOf,
  implementationReturnType,
  mergedReturnType,
  metadataEClassesOf,
  featureGetter,
  featureIsSet,
  featureSetter,
  featureUnsetter,
  isReadOnlyFeature,
  needsImplOnlySetter,
  customBodyNeedsOwnField,
  operationBody,
  overloadDispatch,
  registerBodyImports,
  packageClassName,
  packageFields,
  paramList,
  primitiveDefaultValue,
  primitiveIsNotDefault,
  referencedApiTypes,
  referencedOperationTypes,
  singleValuedFeatures,
  superType,
  superTypeChain,
  switchClassName,
  switchSuperTypes,
  trivialDerivedFormula,
  tsFeatureType,
  tsGetterType,
  tsOperationReturnType,
  tsOptionalScalarType,
  tsScalarType,
  typeGuardsClassName,
  ucfirst,
} from './typescript-filters.js';

// One level up from this file (src/ or, after build, dist/) lands at the
// package root either way, since both are direct children of it - see
// NOTES.md for why this resolves correctly whether running from source
// (tests) or from the built package.
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Records that the current file's body needs `name` from the given
 * location, returning `name` unchanged so it can be used inline exactly
 * where the type name would otherwise be written directly (e.g.
 * `{{ useImport("EAnnotation", "types", {foundational: true}) }} | undefined`).
 * The recording is read back and rendered into real import statements by
 * postProcessFile below, once this file's whole body is known.
 */
function useImport(name: string, location: ImportLocation, opts: { file?: string; foundational: boolean }): string {
  importCollector.add({ name, location, file: opts.file, foundational: opts.foundational });
  return name;
}

export const typescriptTemplateSet: TemplateSet = {
  name: 'typescript',
  description: 'TypeScript code for @typemf/core',
  optionsSchema: typescriptOptionsSchema,
  baseFolder: join(packageRoot, 'templates', 'typescript'),
  validate(pkg, options): string[] {
    beginGeneration(pkg, options);
    // The other checks need names that can be used.
    const unusableNames = [...findUnnamedElements(pkg), ...findInvalidNames(pkg)];
    if (unusableNames.length > 0) return unusableNames;
    return [
      ...findReservedNames(pkg),
      ...findAccessorCollisions(pkg),
      ...findUnresolvedCollisions(pkg).map(
        (c) =>
          `${c.classifierName}.${c.memberName}: ${c.message ?? `name collision between ${c.sources.join(' and ')}`}`
      ),
      ...findUnregisteredGenericSuperTypes(pkg),
      ...findFeatureAnnotationProblems(pkg),
      ...findInvalidDefaults(pkg),
      // Once for the whole tree, from the package of the .ecore file.
      ...(pkg.getESuperPackage() ? [] : findPackageClassCollisions(pkg)),
    ];
  },
  configureEnvironment(env: nunjucks.Environment, { pkg, options }): void {
    // Runs once per package of a generate() call, before it renders: drop any
    // reference a type-text function recorded outside a real generation
    // (a unit test calling tsScalarType directly, say) so it can't leak
    // into the first generated file's header.
    importCollector.clear();
    beginGeneration(pkg, options);
    env.addGlobal('docComment', docComment);
    env.addGlobal('operationBody', operationBody);
    env.addGlobal('featureGetter', featureGetter);
    env.addGlobal('featureSetter', featureSetter);
    env.addGlobal('featureIsSet', featureIsSet);
    env.addGlobal('featureUnsetter', featureUnsetter);
    env.addGlobal('isReadOnlyFeature', isReadOnlyFeature);
    env.addGlobal('needsImplOnlySetter', needsImplOnlySetter);
    env.addGlobal('hasImplOnlySetter', hasImplOnlySetter);
    env.addGlobal('customBodyNeedsOwnField', customBodyNeedsOwnField);
    env.addGlobal('registerBodyImports', registerBodyImports);
    env.addGlobal('overloadDispatch', overloadDispatch);
    env.addGlobal('tsScalarType', tsScalarType);
    env.addGlobal('tsFeatureType', tsFeatureType);
    env.addGlobal('tsGetterType', tsGetterType);
    env.addGlobal('tsOperationReturnType', tsOperationReturnType);
    env.addGlobal('isOptional', isOptional);
    env.addGlobal('isEClass', isEClass);
    env.addGlobal('isEEnum', isEEnum);
    env.addGlobal('isEDataType', isEDataType);
    env.addGlobal('isEReference', isEReference);
    env.addGlobal('paramList', paramList);
    env.addGlobal('argList', argList);
    env.addGlobal('ucfirst', ucfirst);
    env.addGlobal('packageClassName', packageClassName);
    env.addGlobal('factoryClassName', factoryClassName);
    env.addGlobal('switchClassName', switchClassName);
    env.addGlobal('superType', superType);
    env.addGlobal('superTypeChain', superTypeChain);
    env.addGlobal('implementedFeatures', implementedFeatures);
    env.addGlobal('implementedOperations', implementedOperations);
    env.addGlobal('operationImplementations', operationImplementations);
    env.addGlobal('implementationOf', implementationOf);
    env.addGlobal('implementationBody', implementationBody);
    env.addGlobal('implementationReturnType', implementationReturnType);
    env.addGlobal('redeclaredMembers', redeclaredMembers);
    env.addGlobal('classFeatureID', classFeatureID);
    env.addGlobal('classifierAccessor', classifierAccessor);
    env.addGlobal('featureAccessor', featureAccessor);
    env.addGlobal('featureKey', featureKey);
    env.addGlobal('idsName', idsName);
    const fields = packageFields(pkg);
    env.addGlobal('packageField', (element: ENamedElement) => fields.get(element));
    env.addGlobal('switchSuperTypes', switchSuperTypes);
    env.addGlobal('referencedApiTypes', referencedApiTypes);
    env.addGlobal('referencedOperationTypes', referencedOperationTypes);
    env.addGlobal('eClassesOf', eClassesOf);
    env.addGlobal('metadataEClassesOf', metadataEClassesOf);
    env.addGlobal('ecoreEObjectOf', ecoreEObjectOf);
    env.addGlobal('concreteEClassesOf', concreteEClassesOf);
    env.addGlobal('singleValuedFeatures', singleValuedFeatures);
    env.addGlobal('trivialDerivedFormula', trivialDerivedFormula);
    env.addGlobal('findEClassByName', findEClassByName);
    env.addGlobal('jsString', jsString);
    env.addGlobal('detailsEntries', detailsEntries);
    env.addGlobal('runtimeAnnotations', runtimeAnnotations);
    env.addGlobal('hasStoredManyValuedFeature', hasStoredManyValuedFeature);
    env.addGlobal('beanGetterName', beanGetterName);
    env.addGlobal('isPrimitiveValueType', isPrimitiveValueType);
    env.addGlobal('primitiveDefaultValue', primitiveDefaultValue);
    env.addGlobal('primitiveIsNotDefault', primitiveIsNotDefault);
    env.addGlobal('attributeDefault', attributeDefault);
    env.addGlobal('tsOptionalScalarType', tsOptionalScalarType);
    env.addGlobal('groupOperationsByName', groupOperationsByName);
    env.addGlobal('mergedParamList', mergedParamList);
    env.addGlobal('mergedReturnType', mergedReturnType);
    env.addGlobal('isClassifierDerived', isClassifierDerived);
    env.addGlobal('isBookkeepingOperation', isBookkeepingOperation);
    env.addGlobal('metaclassAccessorCollision', metaclassAccessorCollision);
    env.addGlobal('metaclassAccessorCollisionTypeNames', metaclassAccessorCollisionTypeNames);
    env.addGlobal('optionalParamList', optionalParamList);
    env.addGlobal('otherPackageClassifierExpr', otherPackageClassifierExpr);
    env.addGlobal('otherPackageFeatureExpr', otherPackageFeatureExpr);
    env.addGlobal('typeGuardsClassName', typeGuardsClassName);
    env.addGlobal('typeName', typeName);
    env.addGlobal('typeRef', typeRef);
    env.addGlobal('implRef', implRef);
    env.addGlobal('caseName', caseName);
    env.addGlobal('switchClassesOf', switchClassesOf);
    env.addGlobal('featureRefExpr', featureRefExpr);
    env.addGlobal('otherPackageClass', otherPackageClass);
    env.addGlobal('otherPackageFeatureChecks', otherPackageFeatureChecks);
    env.addGlobal('otherSuperTypePackages', otherSuperTypePackages);
    env.addGlobal('useImport', useImport);
  },
  postProcessFile(path, content, options): string {
    const header = importCollector.render(locationOfPath(path), options);
    importCollector.clear();
    return header ? `${header}\n\n${content}` : content;
  },
};
