import { BasicEList } from './BasicEList.js';
import { EClassifierImpl } from './EClassifierImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EDataType } from '../types/EDataType.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';

/** A type whose instances are plain values, such as strings and numbers, not model objects. */
export class EDataTypeImpl extends EClassifierImpl implements EDataType {
  private _serializable: boolean = true;

  eClass(): EClass {
    return getEcorePackageRef().getEDataType();
  }

  isSerializable(): boolean {
    return this._serializable;
  }
  setSerializable(value: boolean): void {
    this.eSet(getEcorePackageRef().getEDataType_Serializable(), value);
  }

  eGet(feature: EStructuralFeature): unknown {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 8:
        return this._serializable;
      default:
        return super.eGet(feature);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 8: {
        const oldValue = this.eGet(feature);
        const wasSet = this.eIsSet(feature);
        this.eBasicSetValue(feature, value);
        if (oldValue !== value) {
          this.eDidRemove(feature, oldValue);
          this.eDidAdd(feature, value);
        }
        this.eAddNotification({
          eventType: 'SET',
          notifier: this,
          feature,
          oldValue,
          newValue: value,
          position: undefined,
          wasSet,
        });
        return;
      }
      default:
        super.eSet(feature, value);
        return;
    }
  }
  eBasicSetValue(feature: EStructuralFeature | number, value: unknown): void {
    const featureId = typeof feature === 'number' ? feature : feature.getFeatureID();
    switch (featureId) {
      case 8:
        this._serializable = value as boolean;
        return;
      default:
        super.eBasicSetValue(feature, value);
        return;
    }
  }

  /** @internal The list of the many-valued feature `featureId`, for bootstrapping the package. */
  eBootstrapList(featureId: number): BasicEList<unknown> {
    switch (featureId) {
      default:
        return super.eBootstrapList(featureId);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 8:
        return this._serializable !== true;
      default:
        return super.eIsSet(feature);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 8: {
        const wasSet = this.eIsSet(feature);
        const oldValue = this._serializable;
        this._serializable = true;
        this.eDidRemove(feature, oldValue);
        if (this.eNotificationRequired()) {
          this.eAddNotification({
            eventType: 'SET',
            notifier: this,
            feature,
            oldValue,
            newValue: feature.getDefaultValue(),
            position: undefined,
            wasSet,
          });
        }
        return;
      }

      default:
        super.eUnset(feature);
        return;
    }
  }
}
