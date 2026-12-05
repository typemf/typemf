import { BasicEList, EAttributeImpl } from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { canAddListValue, canReplaceListValue } from '../list-value-checks.js';

function tagsAttribute(unique: boolean): EAttributeImpl {
  const attribute = new EAttributeImpl();
  attribute.setName('tags');
  attribute.setUpperBound(-1);
  attribute.setUnique(unique);
  return attribute;
}

describe('canReplaceListValue', () => {
  const list = new BasicEList<string>(undefined, undefined, ['a', 'b']);

  it('refuses a value of a unique attribute that is at another index', () => {
    expect(canReplaceListValue(list, tagsAttribute(true), 1, 'a')).toBe(false);
  });

  it('accepts the same value at its own index and a new value', () => {
    expect(canReplaceListValue(list, tagsAttribute(true), 1, 'b')).toBe(true);
    expect(canReplaceListValue(list, tagsAttribute(true), 1, 'c')).toBe(true);
  });

  it('accepts any value of an attribute that is not unique', () => {
    expect(canReplaceListValue(list, tagsAttribute(false), 1, 'a')).toBe(true);
  });

  it('refuses no value, as an emptied or unfinished number field gives', () => {
    expect(canReplaceListValue(list, tagsAttribute(true), 1, undefined)).toBe(false);
    expect(canReplaceListValue(list, tagsAttribute(false), 1, undefined)).toBe(false);
  });
});

describe('canAddListValue', () => {
  const list = new BasicEList<string>(undefined, undefined, ['']);

  it('refuses a value a unique attribute already holds', () => {
    expect(canAddListValue(list, tagsAttribute(true), '')).toBe(false);
    expect(canAddListValue(list, tagsAttribute(true), 'a')).toBe(true);
  });

  it('accepts any value of an attribute that is not unique', () => {
    expect(canAddListValue(list, tagsAttribute(false), '')).toBe(true);
  });
});
