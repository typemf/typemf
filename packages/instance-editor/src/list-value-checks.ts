import { EList, EStructuralFeature } from '@typemf/core';

/**
 * Whether the element at `index` of `list`, the value of the many-valued `feature`, may be
 * replaced by `value`: a unique feature's list takes a value only once, so a value it already
 * holds at another index is refused. Checked before the editor changes the list, so that a refused
 * value leaves the list (and the document) untouched.
 */
export function canReplaceListValue(
  list: EList<unknown>,
  feature: EStructuralFeature,
  index: number,
  value: unknown
): boolean {
  if (!feature.isUnique()) return true;
  const current = list.indexOf(value);
  return current === -1 || current === index;
}

/** Whether `value` may be appended to `list`, the value of the many-valued `feature`. */
export function canAddListValue(list: EList<unknown>, feature: EStructuralFeature, value: unknown): boolean {
  return !feature.isUnique() || !list.contains(value);
}
