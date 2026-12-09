import { BasicEList } from './BasicEList.js';
import { ENamedElementImpl } from './ENamedElementImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EClassifier } from '../types/EClassifier.js';
import { EList } from '../types/EList.js';
import { EPackage } from '../types/EPackage.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { ETypeParameter } from '../types/ETypeParameter.js';
import { EEnum } from '../types/EEnum.js';
import { EObject } from '../types/EObject.js';
import { TypeScriptClass } from '../types/TypeScriptClass.js';
import { EObjectImpl } from './EObjectImpl.js';
import { getEcoreDataType } from './metamodel-helpers.js';

/** A type that typed elements refer to: a class or a data type. */
export class EClassifierImpl extends ENamedElementImpl implements EClassifier {
  private _instanceClassName: string | undefined;

  private _instanceClass: TypeScriptClass<unknown> | undefined;

  private _defaultValueCache: unknown | undefined;
  private _defaultValueCacheGeneration = -1;

  private _instanceTypeName: string | undefined;

  private _ePackage: EPackage | undefined;

  private _eTypeParametersCache: BasicEList<ETypeParameter> | undefined;

  private get _eTypeParameters(): BasicEList<ETypeParameter> {
    this._eTypeParametersCache ??= new BasicEList<ETypeParameter>(
      this,
      getEcorePackageRef().getEClassifier_ETypeParameters()
    );
    return this._eTypeParametersCache;
  }

  private classifierId = -1;

  getClassifierID(): number {
    return this.classifierId;
  }

  /** Sets the classifier's ID; called by generated packages. */
  setClassifierID(id: number): void {
    this.classifierId = id;
  }

  eClass(): EClass {
    return getEcorePackageRef().getEClassifier();
  }

  getInstanceClassName(): string | undefined {
    return this._instanceClassName;
  }
  setInstanceClassName(value: string | undefined): void {
    this.eSet(getEcorePackageRef().getEClassifier_InstanceClassName(), value);
  }
  getInstanceClass(): TypeScriptClass<unknown> | undefined {
    return this._instanceClass;
  }

  setInstanceClass(value: TypeScriptClass<unknown> | undefined): void {
    this._instanceClass = value;
  }

  getDefaultValue(): unknown {
    if (this._defaultValueCacheGeneration !== EObjectImpl.getModelGeneration()) {
      this._defaultValueCache = (() => {
        switch (this.eClass().getName()) {
          case 'EEnum': {
            const first = (this as unknown as EEnum).getELiterals().toArray().at(0);
            return first?.getLiteral();
          }
          case 'EDataType':
            break;
          default:
            return undefined;
        }
        // As EMF: the zero of a primitive instance class; Ecore's data type of the same class says which.
        switch (getEcoreDataType(this)?.getName()) {
          case 'EBoolean':
            return false;
          case 'EInt':
          case 'EFloat':
          case 'EDouble':
          case 'EShort':
          case 'EByte':
            return 0;
          case 'ELong':
            return 0n;
          case 'EChar':
            return '\u0000';
          default:
            return undefined;
        }
      })();
      this._defaultValueCacheGeneration = EObjectImpl.getModelGeneration();
    }
    return this._defaultValueCache!;
  }
  getInstanceTypeName(): string | undefined {
    return this._instanceTypeName;
  }
  setInstanceTypeName(value: string | undefined): void {
    this.eSet(getEcorePackageRef().getEClassifier_InstanceTypeName(), value);
  }
  getEPackage(): EPackage | undefined {
    return this._ePackage;
  }

  setEPackage(value: EPackage | undefined): void {
    this._ePackage = value;
  }
  getETypeParameters(): EList<ETypeParameter> {
    return this._eTypeParameters;
  }
  isInstance(object: unknown): boolean {
    switch (this.eClass().getName()) {
      case 'EClass':
        if (!(object instanceof EObjectImpl)) return false;
        // As EMF: every object is an instance of Ecore's EObject, which is no supertype in the metamodel.
        if ((this as EClassifier) === getEcorePackageRef().getEObject()) return true;
        return (this as unknown as EClass).isSuperTypeOf((object as EObject).eClass());
      case 'EEnum':
        return typeof object === 'string' && (this as unknown as EEnum).getEEnumLiteralByLiteral(object) !== undefined;
      default:
        switch (getEcoreDataType(this)?.getName()) {
          case 'EString':
          case 'EChar':
          case 'ECharacterObject':
          case 'EBigDecimal':
            return typeof object === 'string';
          case 'EInt':
          case 'EIntegerObject':
          case 'EDouble':
          case 'EDoubleObject':
          case 'EFloat':
          case 'EFloatObject':
          case 'EShort':
          case 'EShortObject':
          case 'EByte':
          case 'EByteObject':
            return typeof object === 'number';
          case 'ELong':
          case 'ELongObject':
          case 'EBigInteger':
            return typeof object === 'bigint';
          case 'EBoolean':
          case 'EBooleanObject':
            return typeof object === 'boolean';
          case 'EDate':
            return object instanceof Date;
          case 'EByteArray':
            return object instanceof Uint8Array;
          default:
            return object !== undefined && object !== null;
        }
    }
  }

  eGet(feature: EStructuralFeature): unknown {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2:
        return this._instanceClassName;
      case 3:
        return this._instanceClass;

      case 4:
        return this.getDefaultValue();
      case 5:
        return this._instanceTypeName;
      case 6:
        return this._ePackage;
      case 7:
        return this._eTypeParameters;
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
      case 5: {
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
      case 7: {
        const list = this._eTypeParameters;
        list.clear();
        list.addAll((value ?? []) as Iterable<ETypeParameter>);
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
        this._instanceClassName = value as string | undefined;
        return;
      case 3:
        this._instanceClass = value as TypeScriptClass<unknown> | undefined;
        return;
      case 5:
        this._instanceTypeName = value as string | undefined;
        return;
      case 6:
        this._ePackage = value as EPackage | undefined;
        return;
      default:
        super.eBasicSetValue(feature, value);
        return;
    }
  }

  /** @internal The list of the many-valued feature `featureId`, for bootstrapping the package. */
  eBootstrapList(featureId: number): BasicEList<unknown> {
    switch (featureId) {
      case 7:
        this._eTypeParametersCache ??= new BasicEList<ETypeParameter>(this);
        return this._eTypeParametersCache;
      default:
        return super.eBootstrapList(featureId);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2:
        return this._instanceClassName !== undefined;
      case 3:
        return this._instanceClass !== undefined;

      case 4:
        return this.getDefaultValue() !== undefined;
      case 5:
        return this._instanceTypeName !== undefined;
      case 6:
        return this._ePackage !== undefined;
      case 7:
        return this._eTypeParametersCache !== undefined && this._eTypeParametersCache.size() !== 0;
      default:
        return super.eIsSet(feature);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 2: {
        EObjectImpl.eRunInChain(() => {
          this.setInstanceClassName(undefined);
        });
        return;
      }

      case 3: {
        const wasSet = this.eIsSet(feature);
        const oldValue = this._instanceClass;
        this._instanceClass = undefined;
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
          this.setInstanceTypeName(undefined);
        });
        return;
      }

      case 6: {
        EObjectImpl.eRunInChain(() => {
          const wasSet = this.eIsSet(feature);
          const oldValue = this._ePackage;
          this._ePackage = undefined;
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

      case 7:
        this._eTypeParameters.clear();
        return;

      default:
        super.eUnset(feature);
        return;
    }
  }
}
