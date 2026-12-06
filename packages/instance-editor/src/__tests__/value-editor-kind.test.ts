import { EcorePackageImpl, EDataTypeImpl, EEnumImpl, EPackageImpl } from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { characterInput, initialListValue, valueEditorKind } from '../value-editor-kind.js';

const ecore = EcorePackageImpl.eINSTANCE;

/** A data type of a user's package with the instance class `instanceClassName` (#110). */
function userType(name: string, instanceClassName?: string): EDataTypeImpl {
  const pkg = new EPackageImpl();
  pkg.setName('p');
  pkg.setNsURI('http://example.org/p110');
  const dataType = new EDataTypeImpl();
  dataType.setName(name);
  if (instanceClassName !== undefined) dataType.setInstanceClassName(instanceClassName);
  pkg.getEClassifiers().add(dataType);
  return dataType;
}

describe('valueEditorKind', () => {
  it("picks the field of Ecore's data types", () => {
    expect(valueEditorKind(ecore.getEBoolean())).toBe('checkbox');
    expect(valueEditorKind(ecore.getEIntegerObject())).toBe('number');
    expect(valueEditorKind(ecore.getELong())).toBe('bigint');
    expect(valueEditorKind(ecore.getEChar())).toBe('character');
    expect(valueEditorKind(ecore.getEString())).toBe('text');
    expect(valueEditorKind(new EEnumImpl())).toBe('enum');
  });

  it("picks the field of a user's data type by its instance class", () => {
    expect(valueEditorKind(userType('Percent', 'int'))).toBe('number');
    expect(valueEditorKind(userType('Ratio', 'java.lang.Double'))).toBe('number');
    expect(valueEditorKind(userType('Flag', 'boolean'))).toBe('checkbox');
    expect(valueEditorKind(userType('Big', 'java.math.BigInteger'))).toBe('bigint');
    expect(valueEditorKind(userType('Ch', 'java.lang.Character'))).toBe('character');
    expect(valueEditorKind(userType('Color', 'com.example.Color'))).toBe('text');
    expect(valueEditorKind(userType('EInt'))).toBe('text');
  });
});

describe('initialListValue', () => {
  it('starts "+ Add" with a value of the type', () => {
    expect(initialListValue(userType('Percent', 'int'))).toBe(0);
    expect(initialListValue(userType('Flag', 'boolean'))).toBe(false);
    expect(initialListValue(ecore.getELong())).toBe(0n);
    expect(initialListValue(ecore.getEBigDecimal())).toBe('0');
    expect(initialListValue(ecore.getEString())).toBe('');
  });

  it("starts a character with EMF's default, U+0000", () => {
    expect(initialListValue(ecore.getEChar())).toBe('\u0000');
    expect(initialListValue(ecore.getECharacterObject())).toBe('\u0000');
    expect(initialListValue(userType('Ch', 'char'))).toBe('\u0000');
  });
});

describe('characterInput', () => {
  it('takes the first character of the text', () => {
    expect(characterInput(ecore.getEChar(), 'AB')).toBe('A');
    expect(characterInput(ecore.getECharacterObject(), '5')).toBe('5');
  });

  it("gives an emptied char field EMF's default, U+0000", () => {
    expect(characterInput(ecore.getEChar(), '')).toBe('\u0000');
    expect(characterInput(userType('Ch', 'char'), '')).toBe('\u0000');
  });

  it('unsets an emptied java.lang.Character field, as the number fields of wrapper types', () => {
    expect(characterInput(ecore.getECharacterObject(), '')).toBeUndefined();
    expect(characterInput(userType('ChObj', 'java.lang.Character'), '')).toBeUndefined();
  });
});
