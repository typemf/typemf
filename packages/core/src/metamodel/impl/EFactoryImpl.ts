import { BasicEList } from './BasicEList.js';
import { EModelElementImpl } from './EModelElementImpl.js';
import { EObjectImpl } from './EObjectImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EClass } from '../types/EClass.js';
import { EDataType } from '../types/EDataType.js';
import { EFactory } from '../types/EFactory.js';
import { EObject } from '../types/EObject.js';
import { EPackage } from '../types/EPackage.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { isEEnum } from '../util/EcoreTypeGuards.js';
import { DynamicEObjectImpl } from './DynamicEObjectImpl.js';
import { getEcoreDataType } from './metamodel-helpers.js';

/** Creates instances of a package's classes and converts data values to and from strings. */
export class EFactoryImpl extends EModelElementImpl implements EFactory {
  private _ePackage: EPackage | undefined;

  eClass(): EClass {
    return getEcorePackageRef().getEFactory();
  }

  getEPackage(): EPackage | undefined {
    return this._ePackage;
  }
  setEPackage(value: EPackage | undefined): void {
    this.eSet(getEcorePackageRef().getEFactory_EPackage(), value);
  }
  create(eClass: EClass): EObject {
    if (eClass.isAbstract() || eClass.isInterface()) {
      throw new Error(`Cannot create an instance of '${eClass.getName()}': it is abstract or an interface.`);
    }
    console.warn(
      `No factory recognizes classifier id ${eClass.getClassifierID()} (${eClass.getName()}) - falling back to a DynamicEObjectImpl. ` +
        'Add a concrete factory for it to avoid this.'
    );
    return new DynamicEObjectImpl(eClass);
  }
  createFromString(eDataType: EDataType, literalValue: string): unknown {
    if (this.getEPackage() !== undefined && eDataType.getEPackage() !== this.getEPackage()) {
      throw new Error(`The datatype '${eDataType.getName()}' is not a valid classifier of this factory's package.`);
    }
    const invalid = (): Error =>
      new Error(`'${literalValue}' is not a valid value of the datatype '${eDataType.getName()}'.`);
    const text = literalValue.trim();
    const integer = (min?: bigint, max?: bigint): bigint => {
      if (!/^[+-]?\d+$/.test(text)) throw invalid();
      const value = BigInt(text);
      if ((min !== undefined && value < min) || (max !== undefined && value > max)) throw invalid();
      return value;
    };
    const decimal = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    if (isEEnum(eDataType)) {
      const literal = eDataType.getEEnumLiteralByLiteral(literalValue);
      if (literal === undefined) throw invalid();
      return literal.getLiteral();
    }
    // A data type converts as Ecore's data type of the same instance class; one of a class Ecore does
    // not have keeps its text.
    switch (getEcoreDataType(eDataType)?.getName()) {
      case 'EString':
        return literalValue;
      case 'EInt':
      case 'EIntegerObject':
        return Number(integer(-2147483648n, 2147483647n));
      case 'EShort':
      case 'EShortObject':
        return Number(integer(-32768n, 32767n));
      case 'EByte':
      case 'EByteObject':
        return Number(integer(-128n, 127n));
      case 'ELong':
      case 'ELongObject':
        return integer(-9223372036854775808n, 9223372036854775807n);
      case 'EBigInteger':
        return integer();
      case 'EDouble':
      case 'EDoubleObject':
      case 'EFloat':
      case 'EFloatObject':
        if (text === 'NaN') return NaN;
        if (text === 'INF' || text === 'Infinity') return Infinity;
        if (text === '-INF' || text === '-Infinity') return -Infinity;
        if (!decimal.test(text)) throw invalid();
        return Number(text);
      case 'EBigDecimal':
        if (!decimal.test(text)) throw invalid();
        return text;
      case 'EBoolean':
      case 'EBooleanObject':
        if (text.toLowerCase() === 'true') return true;
        if (text.toLowerCase() === 'false') return false;
        throw invalid();
      case 'EChar':
      case 'ECharacterObject': {
        // As EMF, untrimmed: a whole number in the int range is a character code, cut to 16 bits;
        // anything else gives its first UTF-16 code unit.
        if (literalValue === '') throw invalid();
        if (/^[+-]?\d+$/.test(literalValue)) {
          const code = BigInt(literalValue);
          if (code >= -2147483648n && code <= 2147483647n) return String.fromCharCode(Number(code) & 0xffff);
        }
        return literalValue.charAt(0);
      }
      case 'EDate': {
        // EMF's formats: yyyy-MM-dd'T'HH:mm:ss.SSSZ, the same without the offset, without the
        // milliseconds, without the seconds, and yyyy-MM-dd. The offset may have a colon, and Z is UTC;
        // a text without an offset is local time, as in EMF. A year has four digits, five or more
        // without a leading zero, or six with a sign but not -000000 (ISO 8601's form, as toISOString
        // writes it); a fraction one to nine digits.
        const match =
          /^(\d{4}|[1-9]\d{4,}|[+-]\d{6})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(
            text
          );
        if (match === null || match[1] === '-000000') throw invalid();
        const field = (index: number): number => Number(match[index] ?? 0);
        const [year, month, day] = [field(1), field(2), field(3)];
        const [hours, minutes, seconds] = [field(4), field(5), field(6)];
        // A fraction of a second, cut to milliseconds.
        const millis = Number(((match[7] ?? '') + '000').slice(0, 3));
        const zone = match[8];
        const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
        const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
        if (daysInMonth === undefined || day < 1 || day > daysInMonth || hours > 23 || minutes > 59 || seconds > 59) {
          throw invalid();
        }
        if (zone === undefined) {
          const date = new Date(0);
          date.setFullYear(year, month - 1, day);
          date.setHours(hours, minutes, seconds, millis);
          // Beyond the range of a JavaScript date.
          if (Number.isNaN(date.getTime())) throw invalid();
          return date;
        }
        let offsetMinutes = 0;
        if (zone !== 'Z') {
          const offset = zone.replace(':', '');
          if (Number(offset.slice(3)) > 59) throw invalid();
          offsetMinutes = (offset[0] === '-' ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(3)));
        }
        // The instant as a number, so that only the result has to lie in the range of a JavaScript
        // date: the days since 1970-01-01 of the proleptic Gregorian calendar (H. Hinnant's
        // days_from_civil), then the time, less the offset.
        const shiftedYear = month <= 2 ? year - 1 : year;
        const era = Math.floor(shiftedYear / 400);
        const yearOfEra = shiftedYear - era * 400;
        const dayOfYear = Math.floor((153 * ((month + 9) % 12) + 2) / 5) + day - 1;
        const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
        const days = era * 146097 + dayOfEra - 719468;
        const instant = ((days * 24 + hours) * 60 + minutes - offsetMinutes) * 60000 + seconds * 1000 + millis;
        if (Math.abs(instant) > 8.64e15) throw invalid();
        return new Date(instant);
      }
      case 'EByteArray': {
        if (!/^([0-9a-fA-F]{2})*$/.test(text)) throw invalid();
        const bytes = new Uint8Array(text.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(text.slice(2 * i, 2 * i + 2), 16);
        return bytes;
      }
      default:
        return literalValue;
    }
  }
  convertToString(eDataType: EDataType, instanceValue: unknown): string | undefined {
    if (this.getEPackage() !== undefined && eDataType.getEPackage() !== this.getEPackage()) {
      throw new Error(`The datatype '${eDataType.getName()}' is not a valid classifier of this factory's package.`);
    }
    if (instanceValue === undefined || instanceValue === null) return undefined;
    // EMF's first date format, yyyy-MM-dd'T'HH:mm:ss.SSSZ, in UTC; a year after 9999 without a sign,
    // as EMF, and one before 1 BC with ISO 8601's sign (EMF writes it without one, as a year BC).
    if (instanceValue instanceof Date) {
      return instanceValue
        .toISOString()
        .replace(/^\+0*(\d{4,})/, '$1')
        .replace(/Z$/, '+0000');
    }
    if (instanceValue instanceof Uint8Array) {
      return [...instanceValue].map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join('');
    }
    // A character as its code, as EMF.
    const type = getEcoreDataType(eDataType)?.getName();
    if (
      (type === 'EChar' || type === 'ECharacterObject') &&
      typeof instanceValue === 'string' &&
      instanceValue !== ''
    ) {
      return String(instanceValue.charCodeAt(0));
    }
    // String(-0) is "0", which would read back as 0.
    if (Object.is(instanceValue, -0)) return '-0';
    return String(instanceValue);
  }

  eGet(feature: EStructuralFeature): unknown {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 1:
        return this._ePackage;
      default:
        return super.eGet(feature);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 1: {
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
      default:
        super.eSet(feature, value);
        return;
    }
  }
  eBasicSetValue(feature: EStructuralFeature | number, value: unknown): void {
    const featureId = typeof feature === 'number' ? feature : feature.getFeatureID();
    switch (featureId) {
      case 1:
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
      default:
        return super.eBootstrapList(featureId);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 1:
        return this._ePackage !== undefined;
      default:
        return super.eIsSet(feature);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    this.requireOwnFeature(feature);
    switch (feature.getFeatureID()) {
      case 1: {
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

      default:
        super.eUnset(feature);
        return;
    }
  }
}
