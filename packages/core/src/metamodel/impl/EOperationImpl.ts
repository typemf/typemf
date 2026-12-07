import { BasicEList } from './BasicEList.js';
import { EObjectImpl } from './EObjectImpl.js';
import { ETypedElementImpl } from './ETypedElementImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EClassifier } from '../types/EClassifier.js';
import { EGenericType } from '../types/EGenericType.js';
import { EList } from '../types/EList.js';
import { EOperation } from '../types/EOperation.js';
import { EParameter } from '../types/EParameter.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { ETypeParameter } from '../types/ETypeParameter.js';

/** An operation of a class, with parameters, a return type and exceptions. */
export class EOperationImpl extends ETypedElementImpl implements EOperation {
  private _eContainingClass: EClass | undefined;

  private _eTypeParametersCache: BasicEList<ETypeParameter> | undefined;

  private get _eTypeParameters(): BasicEList<ETypeParameter> {
    this._eTypeParametersCache ??= new BasicEList<ETypeParameter>(
      this,
      getEcorePackageRef().getEOperation_ETypeParameters()
    );
    return this._eTypeParametersCache;
  }

  private _eParametersCache: BasicEList<EParameter> | undefined;

  private get _eParameters(): BasicEList<EParameter> {
    this._eParametersCache ??= new BasicEList<EParameter>(this, getEcorePackageRef().getEOperation_EParameters());
    return this._eParametersCache;
  }

  private _eExceptionsCache: BasicEList<EClassifier> | undefined;

  private get _eExceptions(): BasicEList<EClassifier> {
    this._eExceptionsCache ??= new BasicEList<EClassifier>(this, getEcorePackageRef().getEOperation_EExceptions());
    return this._eExceptionsCache;
  }

  private _eGenericExceptionsCache: BasicEList<EGenericType> | undefined;

  private get _eGenericExceptions(): BasicEList<EGenericType> {
    this._eGenericExceptionsCache ??= new BasicEList<EGenericType>(
      this,
      getEcorePackageRef().getEOperation_EGenericExceptions()
    );
    return this._eGenericExceptionsCache;
  }

  private operationId = -1;

  getOperationID(): number {
    return this.operationId;
  }

  /** Sets the operation's ID; called by generated packages. */
  setOperationID(id: number): void {
    this.operationId = id;
  }

  eClass(): EClass {
    return getEcorePackageRef().getEOperation();
  }

  getEContainingClass(): EClass | undefined {
    return this._eContainingClass;
  }

  setEContainingClass(value: EClass | undefined): void {
    this._eContainingClass = value;
  }
  getETypeParameters(): EList<ETypeParameter> {
    return this._eTypeParameters;
  }
  getEParameters(): EList<EParameter> {
    return this._eParameters;
  }
  getEExceptions(): EList<EClassifier> {
    return this._eExceptions;
  }
  getEGenericExceptions(): EList<EGenericType> {
    return this._eGenericExceptions;
  }

  isOverrideOf(someOperation: EOperation): boolean {
    if (someOperation === this) return false;
    const thisClass = this.getEContainingClass();
    const otherClass = someOperation.getEContainingClass();
    if (thisClass === undefined || otherClass === undefined) return false;
    if (thisClass === otherClass) return false;
    if (!otherClass.isSuperTypeOf(thisClass)) return false;
    if (this.getName() !== someOperation.getName()) return false;
    const params = this.getEParameters();
    const otherParams = someOperation.getEParameters();
    if (params.size() !== otherParams.size()) return false;
    for (let i = 0; i < params.size(); i++) {
      const type = params.get(i)!.getEType();
      const otherType = otherParams.get(i)!.getEType();
      if (type === otherType) continue;
      const javaClass = type?.getInstanceTypeName() ?? type?.getInstanceClassName();
      const otherJavaClass = otherType?.getInstanceTypeName() ?? otherType?.getInstanceClassName();
      if (javaClass === undefined || javaClass !== otherJavaClass) return false;
    }
    return true;
  }

  eGet(feature: EStructuralFeature): unknown {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 10:
        return this._eContainingClass;
      case 11:
        return this._eTypeParameters;
      case 12:
        return this._eParameters;
      case 13:
        return this._eExceptions;
      case 14:
        return this._eGenericExceptions;
      default:
        return super.eGet(feature);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 11: {
        const list = this._eTypeParameters;
        list.clear();
        list.addAll((value ?? []) as Iterable<ETypeParameter>);
        return;
      }

      case 12: {
        const list = this._eParameters;
        list.clear();
        list.addAll((value ?? []) as Iterable<EParameter>);
        return;
      }

      case 13: {
        const list = this._eExceptions;
        list.clear();
        list.addAll((value ?? []) as Iterable<EClassifier>);
        return;
      }

      case 14: {
        const list = this._eGenericExceptions;
        list.clear();
        list.addAll((value ?? []) as Iterable<EGenericType>);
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
      case 10:
        this._eContainingClass = value as EClass | undefined;
        return;
      default:
        super.eBasicSetValue(feature, value);
        return;
    }
  }

  /** @internal The list of the many-valued feature `featureId`, for bootstrapping the package. */
  eBootstrapList(featureId: number): BasicEList<unknown> {
    switch (featureId) {
      case 11:
        this._eTypeParametersCache ??= new BasicEList<ETypeParameter>(this);
        return this._eTypeParametersCache;
      case 12:
        this._eParametersCache ??= new BasicEList<EParameter>(this);
        return this._eParametersCache;
      case 13:
        this._eExceptionsCache ??= new BasicEList<EClassifier>(this);
        return this._eExceptionsCache;
      case 14:
        this._eGenericExceptionsCache ??= new BasicEList<EGenericType>(this);
        return this._eGenericExceptionsCache;
      default:
        return super.eBootstrapList(featureId);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 10:
        return this._eContainingClass !== undefined;
      case 11:
        return this._eTypeParametersCache !== undefined && this._eTypeParametersCache.size() !== 0;
      case 12:
        return this._eParametersCache !== undefined && this._eParametersCache.size() !== 0;
      case 13:
        return this._eExceptionsCache !== undefined && this._eExceptionsCache.size() !== 0;
      case 14:
        return this._eGenericExceptionsCache !== undefined && this._eGenericExceptionsCache.size() !== 0;
      default:
        return super.eIsSet(feature);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 10: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._eContainingClass;
          this._eContainingClass = undefined;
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

      case 11:
        this._eTypeParameters.clear();
        return;

      case 12:
        this._eParameters.clear();
        return;

      case 13:
        this._eExceptions.clear();
        return;

      case 14:
        this._eGenericExceptions.clear();
        return;

      default:
        super.eUnset(feature);
        return;
    }
  }
}
