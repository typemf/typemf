import { BasicEList } from './BasicEList.js';
import { EObjectImpl } from './EObjectImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EClassifier } from '../types/EClassifier.js';
import { EGenericType } from '../types/EGenericType.js';
import { EList } from '../types/EList.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { ETypeParameter } from '../types/ETypeParameter.js';
import { isETypedElement } from '../util/EcoreTypeGuards.js';
import { handOverNotification } from './NotificationChain.js';

/**
 * A use of a type: a classifier with type arguments, a type parameter, or a wildcard with bounds.
 */
export class EGenericTypeImpl extends EObjectImpl implements EGenericType {
  private _eUpperBound: EGenericType | undefined;

  private _eTypeArgumentsCache: BasicEList<EGenericType> | undefined;

  private get _eTypeArguments(): BasicEList<EGenericType> {
    this._eTypeArgumentsCache ??= new BasicEList<EGenericType>(
      this,
      getEcorePackageRef().getEGenericType_ETypeArguments()
    );
    return this._eTypeArgumentsCache;
  }

  private _eRawTypeCache: EClassifier | undefined;
  private _eRawTypeCacheGeneration = -1;

  private _eLowerBound: EGenericType | undefined;

  private _eTypeParameter: ETypeParameter | undefined;

  private _eClassifier: EClassifier | undefined;

  eClass(): EClass {
    return getEcorePackageRef().getEGenericType();
  }

  getEUpperBound(): EGenericType | undefined {
    return this._eUpperBound;
  }
  setEUpperBound(value: EGenericType | undefined): void {
    this.eSet(getEcorePackageRef().getEGenericType_EUpperBound(), value);
  }
  getETypeArguments(): EList<EGenericType> {
    return this._eTypeArguments;
  }

  getERawType(): EClassifier | undefined {
    if (this._eRawTypeCacheGeneration !== EObjectImpl.getModelGeneration()) {
      this._eRawTypeCache = (() => {
        if (this.getEClassifier() !== undefined) return this.getEClassifier();
        const ecore = getEcorePackageRef();
        const typeParameter = this.getETypeParameter();
        if (typeParameter !== undefined) {
          const container = this.eContainer();
          const needsClass = ecore.getEReference().isInstance(container) || ecore.getEClass().isInstance(container);
          const needed = needsClass
            ? ecore.getEClass()
            : ecore.getEAttribute().isInstance(container)
              ? ecore.getEDataType()
              : ecore.getEClassifier();
          for (const bound of typeParameter.getEBounds()) {
            const rawType = bound.getERawType();
            if (needed.isInstance(rawType)) return rawType;
          }
          return needsClass ? ecore.getEObject() : ecore.getEJavaObject();
        }
        const upperBound = this.getEUpperBound();
        if (upperBound !== undefined) return upperBound.getERawType();
        return ecore.getEJavaObject();
      })();
      this._eRawTypeCacheGeneration = EObjectImpl.getModelGeneration();
    }
    return this._eRawTypeCache!;
  }
  getELowerBound(): EGenericType | undefined {
    return this._eLowerBound;
  }
  setELowerBound(value: EGenericType | undefined): void {
    this.eSet(getEcorePackageRef().getEGenericType_ELowerBound(), value);
  }
  getETypeParameter(): ETypeParameter | undefined {
    return this._eTypeParameter;
  }

  setETypeParameter(value: ETypeParameter | undefined): void {
    EObjectImpl.eRunInChain(() => {
      const ecore = getEcorePackageRef();
      const feature = ecore.getEGenericType_ETypeParameter();
      const oldValue = this._eTypeParameter;
      const wasSet = this.eIsSet(feature);
      // `eType` follows the generic type of a typed element, as in EMF (`EGenericTypeImpl.setERawType`).
      const container = this.eContainer();
      const typedElement =
        isETypedElement(container) && container.getEGenericType() === this && container instanceof EObjectImpl
          ? container
          : undefined;
      const eTypeFeature = ecore.getETypedElement_EType();
      const oldEType = typedElement?.getEType();
      const eTypeWasSet = typedElement?.eIsSet(eTypeFeature) ?? false;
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
      if (typedElement) {
        // A target that `ResourceSet.resolveFeature` found for the old type no longer holds.
        typedElement.eBasicSetValue(eTypeFeature, undefined);
        handOverNotification({
          eventType: 'SET',
          notifier: typedElement,
          feature: eTypeFeature,
          oldValue: oldEType,
          newValue: typedElement.getEType(),
          position: undefined,
          wasSet: eTypeWasSet,
        });
      }
    });
  }
  getEClassifier(): EClassifier | undefined {
    return this._eClassifier;
  }

  setEClassifier(value: EClassifier | undefined): void {
    EObjectImpl.eRunInChain(() => {
      const ecore = getEcorePackageRef();
      const feature = ecore.getEGenericType_EClassifier();
      const oldValue = this._eClassifier;
      const wasSet = this.eIsSet(feature);
      // `eType` follows the generic type of a typed element, as in EMF (`EGenericTypeImpl.setERawType`).
      const container = this.eContainer();
      const typedElement =
        isETypedElement(container) && container.getEGenericType() === this && container instanceof EObjectImpl
          ? container
          : undefined;
      const eTypeFeature = ecore.getETypedElement_EType();
      const oldEType = typedElement?.getEType();
      const eTypeWasSet = typedElement?.eIsSet(eTypeFeature) ?? false;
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
      if (typedElement) {
        // A target that `ResourceSet.resolveFeature` found for the old type no longer holds.
        typedElement.eBasicSetValue(eTypeFeature, undefined);
        handOverNotification({
          eventType: 'SET',
          notifier: typedElement,
          feature: eTypeFeature,
          oldValue: oldEType,
          newValue: typedElement.getEType(),
          position: undefined,
          wasSet: eTypeWasSet,
        });
      }
    });
  }

  eGet(feature: EStructuralFeature): unknown {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0:
        return this._eUpperBound;
      case 1:
        return this._eTypeArguments;

      case 2:
        return this.getERawType();
      case 3:
        return this._eLowerBound;
      case 4:
        return this._eTypeParameter;
      case 5:
        return this._eClassifier;
      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid feature`);
      default:
        throw new Error(`EGenericType has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0: {
        const oldValue = this.eGet(feature);
        EObjectImpl.eRunInChain(() => {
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
        });
        return;
      }
      case 1: {
        const list = this._eTypeArguments;
        list.clear();
        list.addAll((value ?? []) as Iterable<EGenericType>);
        return;
      }

      case 3: {
        const oldValue = this.eGet(feature);
        EObjectImpl.eRunInChain(() => {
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
        });
        return;
      }
      case 4: {
        this.setETypeParameter(value as ETypeParameter | undefined);
        return;
      }
      case 5: {
        this.setEClassifier(value as EClassifier | undefined);
        return;
      }
      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid changeable feature`);
      default:
        throw new Error(`EGenericType has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }
  eBasicSetValue(feature: EStructuralFeature | number, value: unknown): void {
    const featureId = typeof feature === 'number' ? feature : this.eDerivedStructuralFeatureID(feature);
    switch (featureId) {
      case 0:
        this._eUpperBound = value as EGenericType | undefined;
        return;
      case 3:
        this._eLowerBound = value as EGenericType | undefined;
        return;
      case 4:
        this._eTypeParameter = value as ETypeParameter | undefined;
        return;
      case 5:
        this._eClassifier = value as EClassifier | undefined;
        return;
      default:
        throw new Error(`Feature ${String(featureId)} on EGenericType is many-valued or unknown.`);
    }
  }

  /** @internal The list of the many-valued feature `featureId`, for bootstrapping the package. */
  eBootstrapList(featureId: number): BasicEList<unknown> {
    switch (featureId) {
      case 1:
        this._eTypeArgumentsCache ??= new BasicEList<EGenericType>(this);
        return this._eTypeArgumentsCache;
      default:
        throw new Error(`Feature ${String(featureId)} on EGenericType is single-valued or unknown.`);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0:
        return this._eUpperBound !== undefined;
      case 1:
        return this._eTypeArgumentsCache !== undefined && this._eTypeArgumentsCache.size() !== 0;

      case 2:
        return this.getERawType() !== undefined;
      case 3:
        return this._eLowerBound !== undefined;

      case 4:
        return this._eTypeParameter !== undefined;

      case 5:
        return this._eClassifier !== undefined;
      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid feature`);
      default:
        throw new Error(`EGenericType has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eUpperBound;
          this._eUpperBound = undefined;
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

      case 1:
        this._eTypeArguments.clear();
        return;

      case 3: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eLowerBound;
          this._eLowerBound = undefined;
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

      case 4: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eTypeParameter;
          this._eTypeParameter = undefined;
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

      case 5: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eClassifier;
          this._eClassifier = undefined;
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

      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid changeable feature`);
      default:
        throw new Error(`EGenericType has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }
}
