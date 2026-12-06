import { describe, expect, it } from 'vitest';
import {
  convertToString,
  createFromString,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EDataTypeImpl,
  EPackageImpl,
  getEcoreDataType,
  isEDataType,
} from '../../index.js';

/**
 * Data types are known by their `instanceClassName`, as EMF's `getInstanceClass()` (#110). The
 * expected values are what EMF 2.42 gives for the same metamodel (`Probe.java` of the EMF check of
 * #110).
 */
const ecore = EcorePackageImpl.eINSTANCE;

/** Ecore's 33 data types and their instance classes, as EMF's `EcorePackage` has them. */
const ECORE_DATA_TYPES: Record<string, string> = {
  EBigDecimal: 'java.math.BigDecimal',
  EBigInteger: 'java.math.BigInteger',
  EBoolean: 'boolean',
  EBooleanObject: 'java.lang.Boolean',
  EByte: 'byte',
  EByteArray: 'byte[]',
  EByteObject: 'java.lang.Byte',
  EChar: 'char',
  ECharacterObject: 'java.lang.Character',
  EDate: 'java.util.Date',
  EDiagnosticChain: 'org.eclipse.emf.common.util.DiagnosticChain',
  EDouble: 'double',
  EDoubleObject: 'java.lang.Double',
  EEList: 'org.eclipse.emf.common.util.EList',
  EEnumerator: 'org.eclipse.emf.common.util.Enumerator',
  EFeatureMap: 'org.eclipse.emf.ecore.util.FeatureMap',
  EFeatureMapEntry: 'org.eclipse.emf.ecore.util.FeatureMap$Entry',
  EFloat: 'float',
  EFloatObject: 'java.lang.Float',
  EInt: 'int',
  EIntegerObject: 'java.lang.Integer',
  EJavaClass: 'java.lang.Class',
  EJavaObject: 'java.lang.Object',
  ELong: 'long',
  ELongObject: 'java.lang.Long',
  EMap: 'java.util.Map',
  EResource: 'org.eclipse.emf.ecore.resource.Resource',
  EResourceSet: 'org.eclipse.emf.ecore.resource.ResourceSet',
  EShort: 'short',
  EShortObject: 'java.lang.Short',
  EString: 'java.lang.String',
  ETreeIterator: 'org.eclipse.emf.common.util.TreeIterator',
  EInvocationTargetException: 'java.lang.reflect.InvocationTargetException',
};

/** The metamodel of the EMF check: `m.ecore`. */
function buildModel() {
  const pkg = new EPackageImpl();
  pkg.setName('p');
  pkg.setNsURI('http://example.org/p110');
  pkg.setNsPrefix('p');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const dataType = (name: string, instanceClassName?: string) => {
    const d = new EDataTypeImpl();
    d.setName(name);
    if (instanceClassName !== undefined) d.setInstanceClassName(instanceClassName);
    pkg.getEClassifiers().add(d);
    return d;
  };
  const types = {
    Percent: dataType('Percent', 'int'),
    Ratio: dataType('Ratio', 'java.lang.Double'),
    Ch: dataType('Ch', 'char'),
    ChObj: dataType('ChObj', 'java.lang.Character'),
    Flag: dataType('Flag', 'boolean'),
    Bytes: dataType('Bytes', 'byte[]'),
    Color: dataType('Color', 'com.example.Color'),
    NoClass: dataType('NoClass'),
    EInt: dataType('EInt'),
    Day: dataType('Day', 'java.util.Date'),
    Lng: dataType('Lng', 'long'),
    Flt: dataType('Flt', 'float'),
  };
  const book = new EClassImpl();
  book.setName('Book');
  pkg.getEClassifiers().add(book);
  const attr = (name: string, type: EDataType, literal?: string) => {
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(type);
    if (literal !== undefined) a.setDefaultValueLiteral(literal);
    book.getEStructuralFeatures().add(a);
    return a;
  };
  const features = {
    pct: attr('pct', types.Percent),
    ratio: attr('ratio', types.Ratio),
    ch: attr('ch', types.Ch),
    chObj: attr('chObj', types.ChObj),
    flag: attr('flag', types.Flag),
    color: attr('color', types.Color),
    noClass: attr('noClass', types.NoClass),
    eintLike: attr('eintLike', types.EInt),
    lng: attr('lng', types.Lng),
    flt: attr('flt', types.Flt),
    c: attr('c', ecore.getEChar()),
    pct5: attr('pct5', types.Percent, '5'),
  };
  return { pkg, types, book, features, factory: pkg.getEFactoryInstance()! };
}

describe('getEcoreDataType', () => {
  it("gives each of Ecore's data types itself", () => {
    const dataTypes = ecore
      .getEClassifiers()
      .toArray()
      .filter((c) => isEDataType(c));
    expect(dataTypes.map((d) => d.getName()).sort()).toEqual(Object.keys(ECORE_DATA_TYPES).sort());
    for (const dataType of dataTypes) expect(getEcoreDataType(dataType)).toBe(dataType);
  });

  it("gives Ecore's data types their instanceClassName, as EMF's generated package", () => {
    for (const [name, instanceClassName] of Object.entries(ECORE_DATA_TYPES)) {
      expect(ecore.getEClassifier(name)?.getInstanceClassName(), name).toBe(instanceClassName);
    }
    expect(ecore.getEStringToStringMapEntry().getInstanceClassName()).toBe('java.util.Map$Entry');
  });

  it("gives a user's data type Ecore's type of the same instance class", () => {
    for (const [name, instanceClassName] of Object.entries(ECORE_DATA_TYPES)) {
      const d = new EDataTypeImpl();
      d.setName('Mine');
      d.setInstanceClassName(instanceClassName);
      expect(getEcoreDataType(d), instanceClassName).toBe(ecore.getEClassifier(name));
    }
    const { types } = buildModel();
    expect(getEcoreDataType(types.Percent)).toBe(ecore.getEInt());
    expect(getEcoreDataType(types.Ratio)).toBe(ecore.getEDoubleObject());
  });

  it('gives nothing for an unknown class or a data type without one', () => {
    const { types } = buildModel();
    expect(getEcoreDataType(types.Color)).toBeUndefined();
    expect(getEcoreDataType(types.NoClass)).toBeUndefined();
    // Named like Ecore's type, but neither with its class nor in a package with Ecore's nsURI.
    expect(getEcoreDataType(types.EInt)).toBeUndefined();
    expect(getEcoreDataType(ecore.getEClass())).toBeUndefined();
  });

  it("counts a type without a class in a package with Ecore's nsURI as Ecore's type of that name", () => {
    const copy = new EPackageImpl();
    copy.setName('ecore');
    copy.setNsURI(ecore.getNsURI());
    const eInt = new EDataTypeImpl();
    eInt.setName('EInt');
    copy.getEClassifiers().add(eInt);
    const other = new EDataTypeImpl();
    other.setName('Other');
    copy.getEClassifiers().add(other);
    expect(getEcoreDataType(eInt)).toBe(ecore.getEInt());
    expect(getEcoreDataType(other)).toBeUndefined();
  });
});

describe('default values by instance class', () => {
  it('are those of EMF for a new object', () => {
    const { book, features: f, factory } = buildModel();
    const b = factory.create(book);
    expect(b.eGet(f.pct)).toBe(0);
    expect(b.eGet(f.ratio)).toBeUndefined();
    expect(b.eGet(f.ch)).toBe('\u0000');
    expect(b.eGet(f.chObj)).toBeUndefined();
    expect(b.eGet(f.flag)).toBe(false);
    expect(b.eGet(f.color)).toBeUndefined();
    expect(b.eGet(f.noClass)).toBeUndefined();
    expect(b.eGet(f.eintLike)).toBeUndefined();
    expect(b.eGet(f.lng)).toBe(0n);
    expect(b.eGet(f.flt)).toBe(0);
    expect(b.eGet(f.c)).toBe('\u0000');
    expect(b.eGet(f.pct5)).toBe(5);
    for (const feature of Object.values(f)) expect(b.eIsSet(feature), feature.getName()).toBe(false);
  });

  it('are the data types defaults', () => {
    const { types } = buildModel();
    expect(types.Percent.getDefaultValue()).toBe(0);
    expect(types.Flag.getDefaultValue()).toBe(false);
    expect(types.Lng.getDefaultValue()).toBe(0n);
    expect(types.Ch.getDefaultValue()).toBe('\u0000');
    expect(ecore.getEChar().getDefaultValue()).toBe('\u0000');
    expect(types.ChObj.getDefaultValue()).toBeUndefined();
    expect(types.Ratio.getDefaultValue()).toBeUndefined();
  });

  it('make a value equal to the default unset, as EMF', () => {
    const { book, features: f, factory } = buildModel();
    const b = factory.create(book);
    b.eSet(f.pct, 0);
    expect(b.eIsSet(f.pct)).toBe(false);
    b.eSet(f.ch, '\u0000');
    expect(b.eIsSet(f.ch)).toBe(false);
    // A float type keeps -0 apart from 0.
    b.eSet(f.flt, -0);
    expect(b.eIsSet(f.flt)).toBe(true);
  });
});

describe('conversion and isInstance by instance class', () => {
  it("converts a user's int as EInt", () => {
    const { types, factory } = buildModel();
    expect(factory.createFromString(types.Percent, '5')).toBe(5);
    expect(factory.createFromString(types.Percent, '+5')).toBe(5);
    expect(() => factory.createFromString(types.Percent, '5.0')).toThrow();
    expect(() => factory.createFromString(types.Percent, '2147483648')).toThrow();
    expect(factory.convertToString(types.Percent, 5)).toBe('5');
    expect(factory.createFromString(types.Ratio, '1.5')).toBe(1.5);
    expect(factory.createFromString(types.Ratio, 'NaN')).toBeNaN();
    expect(factory.createFromString(types.Lng, '5')).toBe(5n);
    expect(factory.createFromString(types.Flt, '1.5')).toBe(1.5);
  });

  it("converts a user's boolean as EBoolean", () => {
    const { types, factory } = buildModel();
    expect(factory.createFromString(types.Flag, 'true')).toBe(true);
    expect(factory.createFromString(types.Flag, 'TRUE')).toBe(true);
    expect(() => factory.createFromString(types.Flag, 'yes')).toThrow();
  });

  it("converts a user's byte[] as EByteArray", () => {
    const { types, factory } = buildModel();
    expect(factory.createFromString(types.Bytes, '0A')).toEqual(new Uint8Array([10]));
    expect(factory.convertToString(types.Bytes, new Uint8Array([10]))).toBe('0A');
  });

  it('keeps the text of an unknown class or a type without one', () => {
    const { types, factory } = buildModel();
    expect(factory.createFromString(types.Color, 'red')).toBe('red');
    expect(factory.createFromString(types.NoClass, 'x')).toBe('x');
    expect(factory.createFromString(types.EInt, '5')).toBe('5');
  });

  it('checks a value as the type of its instance class', () => {
    const { types } = buildModel();
    expect(types.Percent.isInstance(5)).toBe(true);
    expect(types.Percent.isInstance(5n)).toBe(false);
    expect(types.Percent.isInstance('5')).toBe(false);
    expect(types.Ratio.isInstance(1.5)).toBe(true);
    expect(types.Flag.isInstance(true)).toBe(true);
    expect(types.Flag.isInstance('true')).toBe(false);
    expect(types.Bytes.isInstance(new Uint8Array())).toBe(true);
  });
});

describe('characters as EMF', () => {
  /** Literal, then the character EMF reads and the text it writes for it (EMF check). */
  const cases: Array<[string, string, string]> = [
    ['65', 'A', '65'],
    ['A', 'A', '65'],
    ['5', '\u0005', '5'],
    ['+65', 'A', '65'],
    ['-1', '￿', '65535'],
    ['65536', '\u0000', '0'],
    [' 65', ' ', '32'],
    ['AB', 'A', '65'],
    ['😀', '\ud83d', '55357'],
  ];

  it.each(cases)('reads %j as EMF and writes its code', (literal, character, text) => {
    const { types, factory } = buildModel();
    for (const type of [types.Ch, types.ChObj]) {
      expect(factory.createFromString(type, literal)).toBe(character);
      expect(factory.convertToString(type, character)).toBe(text);
    }
    const ecoreFactory = ecore.getEFactoryInstance()!;
    for (const type of [ecore.getEChar(), ecore.getECharacterObject()]) {
      expect(ecoreFactory.createFromString(type, literal)).toBe(character);
      expect(ecoreFactory.convertToString(type, character)).toBe(text);
    }
  });

  it('rejects an empty literal', () => {
    const { types, factory } = buildModel();
    expect(() => factory.createFromString(types.Ch, '')).toThrow();
    expect(() => ecore.getEFactoryInstance()!.createFromString(ecore.getEChar(), '')).toThrow();
  });

  it('reads a number beyond the int range as its first character, as EMF', () => {
    const { types, factory } = buildModel();
    expect(factory.createFromString(types.Ch, '99999999999')).toBe('9');
  });
});

describe('a data type without a package (#110)', () => {
  // As in the Instance Editor's webview, where a data type arrives without its package.
  const orphan = (instanceClassName: string) => {
    const d = new EDataTypeImpl();
    d.setName('Orphan');
    d.setInstanceClassName(instanceClassName);
    return d;
  };

  it("converts with the factory of Ecore's data type of its class", () => {
    expect(createFromString(orphan('int'), '5')).toBe(5);
    expect(createFromString(orphan('boolean'), 'true')).toBe(true);
    expect(createFromString(orphan('long'), '7')).toBe(7n);
    expect(createFromString(orphan('char'), '65')).toBe('A');
    expect(convertToString(orphan('char'), '5')).toBe('53');
    expect(convertToString(orphan('long'), 7n)).toBe('7');
  });

  it('converts the same way in a package without a factory, as one read from .ecore', () => {
    const pkg = new EPackageImpl();
    pkg.setName('p');
    pkg.setNsURI('http://example.org/no-factory');
    const percent = orphan('int');
    const ch = orphan('char');
    pkg.getEClassifiers().add(percent);
    pkg.getEClassifiers().add(ch);
    expect(pkg.getEFactoryInstance()).toBeUndefined();
    expect(createFromString(percent, '5')).toBe(5);
    expect(convertToString(ch, 'A')).toBe('65');
  });

  it('keeps the text of a class Ecore has no data type for', () => {
    expect(createFromString(orphan('com.example.Color'), 'red')).toBe('red');
    expect(convertToString(orphan('com.example.Color'), 'red')).toBe('red');
  });
});

describe('getEcoreDataType by instanceTypeName, erased as EMF (#110)', () => {
  const typed = (instanceTypeName: string) => {
    const { pkg } = buildModel();
    const d = new EDataTypeImpl();
    d.setName('Typed');
    d.setInstanceTypeName(instanceTypeName);
    pkg.getEClassifiers().add(d);
    return d;
  };

  it('uses the erasure of instanceTypeName when instanceClassName is not set', () => {
    const percent = typed('int');
    expect(getEcoreDataType(percent)).toBe(ecore.getEInt());
    expect(percent.getDefaultValue()).toBe(0);
    expect(percent.getEPackage()!.getEFactoryInstance()!.createFromString(percent, '7')).toBe(7);
    expect(getEcoreDataType(typed('byte[]'))).toBe(ecore.getEByteArray());
    expect(getEcoreDataType(typed('java.util.Map<java.lang.String, java.lang.Integer>'))).toBe(ecore.getEMap());
    // java.util.List is the class of no data type of Ecore.
    expect(getEcoreDataType(typed('java.util.List<java.lang.String>'))).toBeUndefined();
    expect(getEcoreDataType(typed('int[]'))).toBeUndefined();
  });

  it('erases a name without a dot that is not primitive to java.lang.Object, as EMF', () => {
    expect(getEcoreDataType(typed('T'))).toBe(ecore.getEJavaObject());
    expect(getEcoreDataType(typed('List<String>'))).toBe(ecore.getEJavaObject());
    expect(getEcoreDataType(typed('T[]'))).toBeUndefined();
  });

  it('prefers instanceClassName', () => {
    const d = typed('int');
    d.setInstanceClassName('java.lang.Double');
    expect(getEcoreDataType(d)).toBe(ecore.getEDoubleObject());
  });
});
