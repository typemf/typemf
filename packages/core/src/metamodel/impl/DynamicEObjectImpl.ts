import { EClass } from '../types/EClass.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { BasicEList } from './BasicEList.js';
import { EObjectImpl } from './EObjectImpl.js';

/**
 * What a single-valued attribute holds when it is set but has no value: `eSet(f, undefined)` of an
 * attribute with a default value its type lacks (`label : EString = "none"`), EMF's `NIL`. `eGet`
 * returns `undefined` for it and `eIsSet` is true; it never leaves the store.
 */
const NO_VALUE = Symbol('no value');

/** Whether `feature` is a reference; cheaper than `isEReference` on every `eGet`. */
function isReferenceFeature(feature: EStructuralFeature): boolean {
  return 'isContainment' in feature;
}

/**
 * The data types with a negative zero: Ecore's, by name (as `EClassifierImpl` knows them), and
 * others by their Java instance class.
 */
const FLOATING_POINT_TYPES = new Set(['EFloat', 'EFloatObject', 'EDouble', 'EDoubleObject']);
const FLOATING_POINT_CLASSES = new Set(['float', 'double', 'java.lang.Float', 'java.lang.Double']);

/**
 * Whether `value` of `feature` equals `defaultValue` as Java's `equals` compares them, which EMF's
 * `eIsSet` uses: `NaN` equals `NaN`, a `Date` equals one of the same time, and `-0` does not equal
 * `0` for a `float` or `double`, while an `int`, `short` or `byte` has no `-0`.
 */
function equalsDefault(feature: EStructuralFeature, value: unknown, defaultValue: unknown): boolean {
  if (Object.is(value, defaultValue)) return true;
  if (value === 0 && defaultValue === 0) {
    const type = feature.getEType();
    return !(
      FLOATING_POINT_TYPES.has(type?.getName() ?? '') || FLOATING_POINT_CLASSES.has(type?.getInstanceClassName() ?? '')
    );
  }
  return value instanceof Date && defaultValue instanceof Date && value.getTime() === defaultValue.getTime();
}

/**
 * A model object for any class, needing no generated code. Values are stored by the feature's ID
 * in this object's class (`EClass.getFeatureID()`), which, unlike a feature's own ID, is unique
 * even across multiple supertypes. A feature appended to the class after the object was created
 * works; a feature inserted before others shifts their IDs, so the object then reads other
 * features' values, as EMF's dynamic objects do.
 *
 * As EMF's `DynamicEObjectImpl`, an unset single-valued attribute reads as its default value, and
 * an attribute that is not `unsettable` counts as set only while it holds a value other than its
 * default.
 */
export class DynamicEObjectImpl extends EObjectImpl {
  private readonly values = new Map<number, unknown>();

  constructor(private readonly dynamicEClass: EClass) {
    super();
  }

  eClass(): EClass {
    return this.dynamicEClass;
  }

  eGet(feature: EStructuralFeature): unknown {
    this.requireOwnFeature(feature);
    if (feature.isMany()) return this.requireList(feature);
    const id = this.dynamicEClass.getFeatureID(feature);
    if (!this.values.has(id)) return isReferenceFeature(feature) ? undefined : feature.getDefaultValue();
    const value = this.values.get(id);
    return value === NO_VALUE ? undefined : value;
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    this.requireOwnFeature(feature);
    const id = this.dynamicEClass.getFeatureID(feature);

    if (feature.isMany()) {
      // As EMF: clear(), then addAll(). `value` is read after the clear, so eSet(f, eGet(f))
      // leaves the list empty.
      const list = this.requireList(feature);
      list.clear();
      list.addAll((value ?? []) as Iterable<unknown>);
      return;
    }

    this.runAsOperation(feature, () => {
      const oldValue = this.eGet(feature);
      const wasSet = this.eIsSet(feature);
      let newValue: unknown = value ?? undefined;
      if (newValue !== undefined) {
        this.values.set(id, newValue);
      } else if (this.holdsNoValueWhenSetToUndefined(feature)) {
        this.values.set(id, NO_VALUE);
      } else {
        // As EMF: an attribute whose type has a default (a primitive, an enum) is unset, and the
        // SET names the default; so is any other feature, also an unsettable one (#106).
        this.values.delete(id);
        newValue = this.eGet(feature);
      }
      // The same value again changes nothing but still notifies, as EMF: a touch SET.
      if (oldValue !== newValue) {
        this.eDidRemove(feature, oldValue);
        this.eDidAdd(feature, newValue);
      }
      this.eAddNotification({
        eventType: 'SET',
        notifier: this,
        feature,
        oldValue,
        newValue,
        position: undefined,
        wasSet,
      });
    });
  }

  eIsSet(feature: EStructuralFeature): boolean {
    this.requireOwnFeature(feature);
    const id = this.dynamicEClass.getFeatureID(feature);
    if (feature.isMany()) {
      const list = this.values.get(id);
      return list instanceof BasicEList && list.size() !== 0;
    }
    if (!this.values.has(id)) return false;
    const value = this.values.get(id);
    if (value === NO_VALUE || isReferenceFeature(feature) || feature.isUnsettable()) return true;
    // As EMF's dynamicIsSet: the default counts as unset. (EMF's NotificationImpl.wasSet compares
    // unboxed values, so for -0 and NaN its wasSet differs from this; TypeMF uses this for both.)
    return !equalsDefault(feature, value, feature.getDefaultValue());
  }

  eUnset(feature: EStructuralFeature): void {
    this.requireOwnFeature(feature);
    const id = this.dynamicEClass.getFeatureID(feature);
    if (feature.isMany()) {
      this.requireList(feature).clear();
      return;
    }
    this.runAsOperation(feature, () => {
      const wasSet = this.eIsSet(feature);
      const oldValue = this.eGet(feature);
      this.values.delete(id);
      this.eDidRemove(feature, oldValue);
      // As EMF: an unsettable feature notifies UNSET, any other a SET to its default value.
      if (!this.eNotificationRequired()) return;
      this.eAddNotification({
        eventType: feature.isUnsettable() ? 'UNSET' : 'SET',
        notifier: this,
        feature,
        oldValue,
        newValue: feature.getDefaultValue(),
        position: undefined,
        wasSet,
      });
    });
  }

  eBasicSetValue(feature: EStructuralFeature, value: unknown): void {
    const id = this.dynamicEClass.getFeatureID(feature);
    if (value === undefined || value === null) {
      this.values.delete(id);
    } else {
      this.values.set(id, value);
    }
  }

  /**
   * Whether `eSet(feature, undefined)` keeps the feature set without a value, as EMF's
   * `InternalSettingDelegateSingleData.dynamicSet(null)`: an attribute that is not `unsettable`,
   * whose type has no default but which has a default of its own.
   */
  private holdsNoValueWhenSetToUndefined(feature: EStructuralFeature): boolean {
    if (isReferenceFeature(feature) || feature.isUnsettable()) return false;
    return feature.getEType()?.getDefaultValue() === undefined && feature.getDefaultValue() !== undefined;
  }

  /**
   * Runs a change of a single-valued `feature`; for a reference as one operation (see
   * `EObjectImpl.eRunInChain`), since it may change containers and opposite ends too.
   */
  private runAsOperation(feature: EStructuralFeature, change: () => void): void {
    if (isReferenceFeature(feature)) EObjectImpl.eRunInChain(change);
    else change();
  }

  /** The list of a many-valued feature, created when first needed. */
  private requireList(feature: EStructuralFeature): BasicEList<unknown> {
    const id = this.dynamicEClass.getFeatureID(feature);
    let list = this.values.get(id);
    if (list === undefined) {
      list = new BasicEList(this, feature);
      this.values.set(id, list);
    }
    if (!(list instanceof BasicEList)) {
      throw new Error(
        `Feature '${feature.getName()}' is many-valued but holds no EList - a feature may have been inserted into its class '${this.dynamicEClass.getName()}' after this object was created.`
      );
    }
    return list;
  }
}
