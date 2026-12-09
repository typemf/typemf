import { BasicEList } from './BasicEList.js';
import { ENamedElementImpl } from './ENamedElementImpl.js';
import { EObjectImpl } from './EObjectImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EEnum } from '../types/EEnum.js';
import { EEnumLiteral } from '../types/EEnumLiteral.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { EEnumerator } from '../types/EEnumerator.js';

/** One value of an enumeration. */
export class EEnumLiteralImpl extends ENamedElementImpl implements EEnumLiteral {
  private _value: number = 0;

  private _instance: EEnumerator | undefined;

  private _literal: string | undefined;

  private _eEnum: EEnum | undefined;

  eClass(): EClass {
    return getEcorePackageRef().getEEnumLiteral();
  }

  getValue(): number {
    return this._value;
  }
  setValue(value: number): void {
    this.eSet(getEcorePackageRef().getEEnumLiteral_Value(), value);
  }
  getInstance(): EEnumerator | undefined {
    return this._instance;
  }
  setInstance(value: EEnumerator | undefined): void {
    this.eSet(getEcorePackageRef().getEEnumLiteral_Instance(), value);
  }

  getLiteral(): string | undefined {
    return this._literal ?? this.getName();
  }

  setLiteral(value: string | undefined): void {
    EObjectImpl.eRunInChain(() => {
      const oldValue = this._literal;
      const wasSet = this._literal !== undefined;
      this._literal = value;
      if (oldValue !== value) {
        this.eDidRemove(undefined, oldValue);
        this.eDidAdd(undefined, value);
      }
      const feature = getEcorePackageRef().getEEnumLiteral_Literal();
      this.eAddNotification({
        eventType: 'SET',
        notifier: this,
        feature,
        oldValue,
        newValue: value,
        position: undefined,
        wasSet,
      });
    });
  }
  getEEnum(): EEnum | undefined {
    return this._eEnum;
  }

  setEEnum(value: EEnum | undefined): void {
    this._eEnum = value;
  }

  eGet(feature: EStructuralFeature): unknown {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2:
        return this._value;
      case 3:
        return this._instance;

      case 4:
        return this.getLiteral();
      case 5:
        return this._eEnum;
      default:
        return super.eGet(feature);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2: {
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
      case 3: {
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
      case 4: {
        this.setLiteral(value as string | undefined);
        return;
      }
      default:
        super.eSet(feature, value);
        return;
    }
  }
  eBasicSetValue(feature: EStructuralFeature | number, value: unknown): void {
    const featureId = typeof feature === 'number' ? feature : this.eDerivedStructuralFeatureID(feature);
    switch (featureId) {
      case 2:
        this._value = value as number;
        return;
      case 3:
        this._instance = value as EEnumerator | undefined;
        return;
      case 4:
        this._literal = value as string | undefined;
        return;
      case 5:
        this._eEnum = value as EEnum | undefined;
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
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2:
        return this._value !== 0;
      case 3:
        return this._instance !== undefined;

      case 4:
        return this._literal !== undefined;
      case 5:
        return this._eEnum !== undefined;
      default:
        return super.eIsSet(feature);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2: {
        const wasSet = this.eIsSet(feature);
        const oldValue = this._value;
        this._value = 0;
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

      case 3: {
        const wasSet = this.eIsSet(feature);
        const oldValue = this._instance;
        this._instance = undefined;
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

      case 4: {
        const wasSet = this.eIsSet(feature);
        const oldValue = this._literal;
        this._literal = undefined;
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

      case 5: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eEnum;
          this._eEnum = undefined;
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
        });
        return;
      }

      default:
        super.eUnset(feature);
        return;
    }
  }
}
