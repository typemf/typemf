import { EClass } from '../types/EClass.js';
import { EClassifier } from '../types/EClassifier.js';
import { EDataType } from '../types/EDataType.js';
import { EFactory } from '../types/EFactory.js';
import { EList } from '../types/EList.js';
import { EObject } from '../types/EObject.js';
import { EStringToStringMapEntry } from '../types/EStringToStringMapEntry.js';
import { isEDataType, isEEnum } from '../util/EcoreTypeGuards.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EStringToStringMapEntryImpl } from './EStringToStringMapEntryImpl.js';

/**
 * Creates an instance of `eClass` with its package's factory.
 *
 * @throws Error if the package has no factory, or its factory cannot create `eClass` (e.g. it is
 * abstract).
 */
export function createInstanceOf(eClass: EClass): EObject {
  const pkg = eClass.getEPackage();
  const factory = pkg?.getEFactoryInstance();
  if (!factory) {
    throw new Error(
      `Cannot create an instance of '${eClass.getName()}': its EPackage has no EFactoryInstance registered. ` +
        'Generated packages set one themselves; for a package loaded from a .ecore file, call setEFactoryInstance(new DynamicEFactoryImpl()).'
    );
  }
  return factory.create(eClass);
}

/** The value stored under `key` in an annotation's `getDetails()`, or `undefined` if there is none. */
export function detailValue(details: EList<EStringToStringMapEntry>, key: string): string | undefined {
  return details.find((entry) => entry.getKey() === key)?.getValue();
}

/** Stores `value` under `key` in an annotation's `getDetails()`, replacing an existing value. */
export function setDetailValue(details: EList<EStringToStringMapEntry>, key: string, value: string): void {
  const existing = details.find((entry) => entry.getKey() === key);
  if (existing) {
    existing.setValue(value);
    return;
  }
  const entry = new EStringToStringMapEntryImpl();
  entry.setKey(key);
  entry.setValue(value);
  details.add(entry);
}

/**
 * The factory that converts values of `eDataType`, and the data type to pass it: the factory of
 * the data type's package, or, without a package or without a factory in it, that of Ecore's data
 * type of the same Java class (`getEcoreDataType`). That covers a data type that reached the
 * Instance Editor's webview without its package, and one of a package read from a `.ecore` file
 * without `setEFactoryInstance()`.
 */
function converterOf(eDataType: EDataType): { factory: EFactory; dataType: EDataType } | undefined {
  const factory = eDataType.getEPackage()?.getEFactoryInstance();
  if (factory) return { factory, dataType: eDataType };
  const ecoreDataType = getEcoreDataType(eDataType);
  const ecoreFactory = ecoreDataType?.getEPackage()?.getEFactoryInstance();
  return ecoreDataType && ecoreFactory ? { factory: ecoreFactory, dataType: ecoreDataType } : undefined;
}

/**
 * Converts `literal`, the string form used in documents, to a value of `eDataType` with the
 * factory of the data type's package, as EMF's `EcoreUtil.createFromString`. A data type without
 * a package, or of a package without a factory, converts with the factory of Ecore's data type of
 * the same Java class; without either, returns `literal` unchanged.
 *
 * @throws Error if `literal` is not a valid value of `eDataType`.
 */
export function createFromString(eDataType: EDataType, literal: string): unknown {
  const converter = converterOf(eDataType);
  return converter ? converter.factory.createFromString(converter.dataType, literal) : literal;
}

/**
 * Converts `value`, a value of `eDataType`, to the string form used in documents with the factory
 * of the data type's package, as EMF's `EcoreUtil.convertToString`. Returns `undefined` for
 * `undefined` or `null`. A data type without a package, or of a package without a factory,
 * converts with the factory of Ecore's data type of the same Java class; without either, uses
 * `String(value)`.
 */
export function convertToString(eDataType: EDataType, value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const converter = converterOf(eDataType);
  return converter ? converter.factory.convertToString(converter.dataType, value) : String(value);
}

const PRIMITIVE_CLASSES = new Set(['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short']);

/**
 * The class name EMF's `EClassifierImpl.setInstanceTypeName` derives from `typeName`: the erasure
 * of a parameterized type with its array brackets (`java.util.List<E>[]` gives
 * `java.util.List[]`), and `java.lang.Object` for a name without a dot that is not primitive,
 * which EMF takes for a type parameter.
 */
function instanceClassNameOf(typeName: string): string {
  const typeArguments = typeName.indexOf('<');
  if (typeArguments !== -1) {
    let className = typeName.substring(0, typeArguments);
    if (!typeName.includes('.') && !PRIMITIVE_CLASSES.has(className)) className = 'java.lang.Object';
    const end = typeName.lastIndexOf('>');
    return end !== -1 ? className + typeName.substring(end + 1) : className;
  }
  if (typeName.includes('.')) return typeName;
  const brackets = typeName.indexOf('[');
  const base = brackets !== -1 ? typeName.substring(0, brackets) : typeName;
  if (PRIMITIVE_CLASSES.has(base)) return typeName;
  return 'java.lang.Object' + (brackets !== -1 ? typeName.substring(brackets) : '');
}

/** Ecore's nsURI, the package whose data types count by their name too (see `getEcoreDataType`). */
const ECORE_NS_URI = 'http://www.eclipse.org/emf/2002/Ecore';

let ecoreDataTypesByClass: Map<string, EDataType> | undefined;

/** Ecore's data types by their `instanceClassName`. */
function ecoreDataTypesByInstanceClass(): Map<string, EDataType> {
  if (ecoreDataTypesByClass) return ecoreDataTypesByClass;
  const ecore = getEcorePackageRef();
  const byClass = new Map<string, EDataType>();
  for (const classifier of ecore.getEClassifiers()) {
    const instanceClassName = classifier.getInstanceClassName();
    if (instanceClassName !== undefined && isEDataType(classifier)) byClass.set(instanceClassName, classifier);
  }
  // The package sets its nsURI last: kept only once the package is complete.
  if (ecore.getNsURI() !== undefined) ecoreDataTypesByClass = byClass;
  return byClass;
}

/**
 * The data type of Ecore that `dataType` converts, defaults and checks values as: the one with the
 * same `instanceClassName` (`int` gives `EInt`, `java.lang.Double` `EDoubleObject`,
 * `java.util.Date` `EDate`), as EMF decides by the instance class. Without `instanceClassName`,
 * the erasure of `instanceTypeName` counts, as EMF's `setInstanceTypeName` sets the class name
 * (`java.util.Map<K, V>` gives `EMap`, `int` `EInt`). A data type without either
 * `instanceClassName` counts as Ecore's data type of the same name only in a package with Ecore's
 * nsURI (a copy of Ecore). `undefined` for a class Ecore has no data type for, for a data type
 * without a class, and for classes and enums.
 */
export function getEcoreDataType(dataType: EClassifier): EDataType | undefined {
  if (!isEDataType(dataType) || isEEnum(dataType)) return undefined;
  const typeName = dataType.getInstanceTypeName();
  const instanceClassName =
    dataType.getInstanceClassName() ?? (typeName !== undefined ? instanceClassNameOf(typeName) : undefined);
  if (instanceClassName !== undefined) return ecoreDataTypesByInstanceClass().get(instanceClassName);
  if (dataType.getEPackage()?.getNsURI() !== ECORE_NS_URI) return undefined;
  const sameName = getEcorePackageRef().getEClassifier(dataType.getName() ?? '');
  return sameName !== undefined && isEDataType(sameName) && sameName.getInstanceClassName() !== undefined
    ? sameName
    : undefined;
}
