import { getEcoreDataType, isEDataType, isEEnum } from '@typemf/core';

/** The field an attribute value is edited in. */
export type ValueEditorKind = 'enum' | 'checkbox' | 'number' | 'bigint' | 'character' | 'text';

const KIND_BY_ECORE_TYPE: Record<string, ValueEditorKind> = {
  EBoolean: 'checkbox',
  EBooleanObject: 'checkbox',
  EInt: 'number',
  EIntegerObject: 'number',
  EDouble: 'number',
  EDoubleObject: 'number',
  EFloat: 'number',
  EFloatObject: 'number',
  EShort: 'number',
  EShortObject: 'number',
  EByte: 'number',
  EByteObject: 'number',
  ELong: 'bigint',
  ELongObject: 'bigint',
  EBigInteger: 'bigint',
  EChar: 'character',
  ECharacterObject: 'character',
};

/**
 * The field for a value of `eType`: a select for an enum, otherwise by the data type of Ecore that
 * `eType` stands for (`getEcoreDataType`, by its Java instance class), so that a data type of the
 * user's with `instanceClassName="int"` gets a number field as `EInt` does. Text for anything else.
 */
export function valueEditorKind(eType: unknown): ValueEditorKind {
  if (isEEnum(eType)) return 'enum';
  if (!isEDataType(eType)) return 'text';
  return KIND_BY_ECORE_TYPE[getEcoreDataType(eType)?.getName() ?? ''] ?? 'text';
}

/**
 * The value "+ Add" starts a new entry of a many-valued attribute of `eType` with: `false`, `0`,
 * `0n`, `'0'` for a big decimal, EMF's default `'\u0000'` for a character, `''` otherwise.
 */
export function initialListValue(eType: unknown): unknown {
  switch (valueEditorKind(eType)) {
    case 'checkbox':
      return false;
    case 'number':
      return 0;
    case 'bigint':
      return 0n;
    case 'character':
      return '\u0000';
    default:
      return isEDataType(eType) && getEcoreDataType(eType)?.getName() === 'EBigDecimal' ? '0' : '';
  }
}

/**
 * The value a character field of `eType` gives for its text: the first character, or for an
 * emptied field EMF's default `'\u0000'` of a `char` and no value (unset) for a
 * `java.lang.Character`, as the number fields of the wrapper types.
 */
export function characterInput(eType: unknown, text: string): string | undefined {
  if (text !== '') return text.charAt(0);
  const isWrapper = isEDataType(eType) && getEcoreDataType(eType)?.getName() === 'ECharacterObject';
  return isWrapper ? undefined : '\u0000';
}
