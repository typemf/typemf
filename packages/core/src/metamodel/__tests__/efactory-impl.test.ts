import { describe, expect, it, vi } from 'vitest';
import { EClass } from '../types/EClass.js';
import { DynamicEObjectImpl } from '../impl/DynamicEObjectImpl.js';
import { EDataTypeImpl } from '../impl/EDataTypeImpl.js';
import { EEnumImpl } from '../impl/EEnumImpl.js';
import { EEnumLiteralImpl } from '../impl/EEnumLiteralImpl.js';
import { EFactoryImpl } from '../impl/EFactoryImpl.js';
import { EObject } from '../types/EObject.js';
import { EPackageImpl } from '../impl/EPackageImpl.js';
import { EClassImpl } from '../impl/EClassImpl.js';
import { DynamicEFactoryImpl } from '../impl/DynamicEFactoryImpl.js';
import { EcorePackageImpl } from '../impl/EcorePackageImpl.js';
import { EcoreFactoryImpl } from '../impl/EcoreFactoryImpl.js';
import { EcoreFactory } from '../EcoreFactory.js';
// Ecore must be initialized before metaclass instances can be created.
void EcorePackageImpl.eINSTANCE;

class TestFactory extends EFactoryImpl {
  create(_eClass: EClass): EObject {
    throw new Error('not needed for these tests');
  }
}

/** A data type with the instance class of Ecore's data type `name`, which it converts as (#110). */
function dataType(name: string): EDataTypeImpl {
  const d = new EDataTypeImpl();
  d.setName(name);
  const instanceClassName = EcorePackageImpl.eINSTANCE.getEClassifier(name)?.getInstanceClassName();
  if (instanceClassName !== undefined) d.setInstanceClassName(instanceClassName);
  return d;
}

describe('EFactoryImpl data type conversion', () => {
  it('converts every built-in Ecore data type, including the *Object variants', () => {
    const factory = new TestFactory();
    expect(factory.createFromString(dataType('EString'), 'hello')).toBe('hello');

    expect(factory.createFromString(dataType('EInt'), '42')).toBe(42);
    expect(factory.createFromString(dataType('EIntegerObject'), '42')).toBe(42);
    expect(factory.createFromString(dataType('ELong'), '42')).toBe(42n);
    expect(factory.createFromString(dataType('ELongObject'), '42')).toBe(42n);
    expect(factory.createFromString(dataType('EDouble'), '3.14')).toBe(3.14);
    expect(factory.createFromString(dataType('EDoubleObject'), '3.14')).toBe(3.14);
    expect(factory.createFromString(dataType('EFloat'), '3.14')).toBe(3.14);
    expect(factory.createFromString(dataType('EFloatObject'), '3.14')).toBe(3.14);
    expect(factory.createFromString(dataType('EShort'), '7')).toBe(7);
    expect(factory.createFromString(dataType('EShortObject'), '7')).toBe(7);
    expect(factory.createFromString(dataType('EByte'), '3')).toBe(3);
    expect(factory.createFromString(dataType('EByteObject'), '3')).toBe(3);

    expect(factory.createFromString(dataType('EBoolean'), 'true')).toBe(true);
    expect(factory.createFromString(dataType('EBooleanObject'), 'false')).toBe(false);

    expect(factory.createFromString(dataType('EChar'), 'x')).toBe('x');
    expect(factory.createFromString(dataType('ECharacterObject'), '121')).toBe('y');

    expect(factory.createFromString(dataType('EBigInteger'), '123456789012345678901234567890')).toBe(
      123456789012345678901234567890n
    );

    // JavaScript has no arbitrary-precision decimal type, so EBigDecimal stays a string.
    expect(factory.createFromString(dataType('EBigDecimal'), '3.14159265358979')).toBe('3.14159265358979');

    const date = factory.createFromString(dataType('EDate'), '2026-01-15T00:00:00.000Z') as Date;
    expect(date).toBeInstanceOf(Date);
    expect(date.toISOString()).toBe('2026-01-15T00:00:00.000Z');
  });

  it('keeps every ELong exact, beyond the range of a JavaScript number', () => {
    const factory = new TestFactory();
    expect(factory.createFromString(dataType('ELong'), '9007199254740993')).toBe(9007199254740993n);
    expect(factory.convertToString(dataType('ELong'), 9007199254740993n)).toBe('9007199254740993');
  });

  it('throws for an invalid or out-of-range literal instead of returning NaN', () => {
    const factory = new TestFactory();
    for (const [type, literal] of [
      ['EInt', 'abc'],
      ['EInt', '1.5'],
      ['EInt', '2147483648'],
      ['EByte', '128'],
      ['ELong', '9223372036854775808'],
      ['EDouble', 'x1'],
      ['EBigDecimal', '1,5'],
      ['EBoolean', 'yes'],
      ['EChar', ''],
      ['EDate', 'not a date'],
      ['EByteArray', 'ABC'],
    ] as const) {
      expect(() => factory.createFromString(dataType(type), literal), `${type} '${literal}'`).toThrow(
        /is not a valid value/
      );
    }
  });

  it('reads booleans case-insensitively and the XML Schema forms of special doubles', () => {
    const factory = new TestFactory();
    expect(factory.createFromString(dataType('EBoolean'), 'TRUE')).toBe(true);
    expect(factory.createFromString(dataType('EDouble'), 'INF')).toBe(Infinity);
    expect(factory.createFromString(dataType('EDouble'), '-INF')).toBe(-Infinity);
    expect(factory.createFromString(dataType('EDouble'), 'NaN')).toBeNaN();
    expect(factory.createFromString(dataType('EDouble'), '1e-7')).toBe(1e-7);
  });

  it('converts EByteArray to and from hexadecimal', () => {
    const factory = new TestFactory();
    const bytes = factory.createFromString(dataType('EByteArray'), '00ff10') as Uint8Array;
    expect([...bytes]).toEqual([0, 255, 16]);
    expect(factory.convertToString(dataType('EByteArray'), bytes)).toBe('00FF10');
  });

  it('converts an enum literal, rejecting one the enum does not have', () => {
    const factory = new TestFactory();
    const color = new EEnumImpl();
    color.setName('Color');
    for (const name of ['red', 'green']) {
      const literal = new EEnumLiteralImpl();
      literal.setName(name);
      color.getELiterals().add(literal);
    }
    expect(factory.createFromString(color, 'green')).toBe('green');
    expect(() => factory.createFromString(color, 'blue')).toThrow(/is not a valid value/);
  });

  it('converts undefined and null to undefined', () => {
    const factory = new TestFactory();
    expect(factory.convertToString(dataType('EString'), undefined)).toBeUndefined();
    expect(factory.convertToString(dataType('EString'), null)).toBeUndefined();
  });

  it("converts EDate to EMF's first date format, in UTC", () => {
    const factory = new TestFactory();
    const date = new Date('2026-06-01T12:30:00.000Z');
    expect(factory.convertToString(dataType('EDate'), date)).toBe('2026-06-01T12:30:00.000+0000');
  });

  it('returns the literal unchanged for an unknown data type', () => {
    const factory = new TestFactory();
    expect(factory.createFromString(dataType('MyCustomType'), 'whatever')).toBe('whatever');
  });

  it('throws for a data type from a different package', () => {
    const factory = new TestFactory();
    const ownPackage = new EPackageImpl();
    ownPackage.setName('mine');
    factory.setEPackage(ownPackage);

    const otherPackage = new EPackageImpl();
    otherPackage.setName('theirs');
    const foreignType = dataType('EInt');
    foreignType.setEPackage(otherPackage);

    expect(() => factory.createFromString(foreignType, '1')).toThrow(/not a valid classifier/);
  });

  it('compares the packages also when the factory has none, as EMF', () => {
    const factory = new TestFactory();
    expect(factory.createFromString(dataType('EInt'), '1')).toBe(1);

    const packaged = dataType('EInt');
    const pkg = new EPackageImpl();
    pkg.setName('theirs');
    packaged.setEPackage(pkg);
    expect(() => factory.createFromString(packaged, '1')).toThrow(/not a valid classifier/);
  });
});

describe('EFactoryImpl.create()', () => {
  /** A factory of a new package `name` with one class `className`, as EMF's dynamic packages have. */
  function packageWithClass(name: string, className: string) {
    const pkg = new EPackageImpl();
    pkg.setName(name);
    const factory = new EFactoryImpl();
    pkg.setEFactoryInstance(factory);
    const eClass = new EClassImpl();
    eClass.setName(className);
    pkg.getEClassifiers().add(eClass);
    return { pkg, factory, eClass };
  }

  it('creates a DynamicEObjectImpl for a class of its own package, without a message', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { factory, eClass } = packageWithClass('mine', 'Thing');
      const instance = factory.create(eClass);
      expect(instance).toBeInstanceOf(DynamicEObjectImpl);
      expect(instance.eClass()).toBe(eClass);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('throws for a class of another package, as EMF', () => {
    const { factory } = packageWithClass('mine', 'Thing');
    const { eClass: foreign } = packageWithClass('theirs', 'Foreign');
    expect(() => factory.create(foreign)).toThrow("The class 'Foreign' is not a valid classifier.");
  });

  it('compares the packages also when the factory has none, as EMF', () => {
    const factory = new EFactoryImpl();
    const { eClass: packaged } = packageWithClass('theirs', 'Packaged');
    expect(() => factory.create(packaged)).toThrow("The class 'Packaged' is not a valid classifier.");

    const loose = new EClassImpl();
    loose.setName('Loose');
    expect(factory.create(loose)).toBeInstanceOf(DynamicEObjectImpl);
  });

  it('throws for an abstract class', () => {
    const { factory, eClass } = packageWithClass('mine', 'AbstractThing');
    eClass.setAbstract(true);
    expect(() => factory.create(eClass)).toThrow("Cannot create an instance of 'AbstractThing': it is abstract.");
  });

  it('creates an interface that is not abstract, as EMF', () => {
    const { factory, eClass } = packageWithClass('mine', 'InterfaceThing');
    eClass.setInterface(true);
    expect(factory.create(eClass).eClass()).toBe(eClass);
  });
});

describe('DynamicEFactoryImpl.create()', () => {
  it('creates a class of any package, without a message', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const eClass = new EClassImpl();
      eClass.setName('Thing');
      expect(new DynamicEFactoryImpl().create(eClass).eClass()).toBe(eClass);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('throws for an abstract class and creates an interface that is not abstract', () => {
    const abstractClass = new EClassImpl();
    abstractClass.setName('AbstractThing');
    abstractClass.setAbstract(true);
    expect(() => new DynamicEFactoryImpl().create(abstractClass)).toThrow(/'AbstractThing': it is abstract/);

    const interfaceClass = new EClassImpl();
    interfaceClass.setName('InterfaceThing');
    interfaceClass.setInterface(true);
    expect(new DynamicEFactoryImpl().create(interfaceClass).eClass()).toBe(interfaceClass);
  });
});

describe('the generated EcoreFactoryImpl and EcorePackageImpl', () => {
  it('throws for an abstract class of Ecore, as EMF', () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    expect(() => ecore.getEFactoryInstance()!.create(ecore.getEClassifier())).toThrow(
      "The class 'EClassifier' is not a valid classifier."
    );
  });

  it('accepts the same factory again in init() without a message, and throws for another', () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const factory = ecore.getEFactoryInstance();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(EcorePackageImpl.init(factory as EcoreFactory)).toBe(ecore);
      expect(() => EcorePackageImpl.init(new EcoreFactoryImpl())).toThrow(
        /EcorePackageImpl\.init\(\) got another factory after the package was built/
      );
      expect(ecore.getEFactoryInstance()).toBe(factory);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
