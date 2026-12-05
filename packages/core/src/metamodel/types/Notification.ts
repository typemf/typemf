import { EObject } from './EObject.js';
import { EStructuralFeature } from './EStructuralFeature.js';

/** The kind of change a {@link Notification} reports. */
export type NotificationEventType =
  'SET' | 'UNSET' | 'ADD' | 'REMOVE' | 'ADD_MANY' | 'REMOVE_MANY' | 'MOVE' | 'RESOLVE' | 'CREATE';

/**
 * One change to one object, passed to the listeners registered with `EObject.onDidChange()`.
 *
 * What `oldValue`, `newValue` and `position` hold depends on `eventType`:
 * - `SET`, `UNSET`: the feature's value before and after. A `SET` in a list (`EList.set()`)
 *   holds the replaced and the new element, and `position` their index. `eUnset` notifies `UNSET`
 *   only for an `unsettable` feature, otherwise a `SET` with the default value as `newValue`, as
 *   EMF. A `SET` may stand for several changes of one operation, such as a child moved from one
 *   container to another (see `EObject.onDidChange`).
 * - `RESOLVE`: `oldValue` is a proxy, `newValue` the object it stood for, which replaced it in the
 *   feature; `position` is its index in a many-valued feature. Not a change of the model: the
 *   reference points to the same object as before (see `ResourceSet.resolveFeature`).
 * - `ADD`: `newValue` is the added element, `position` its index.
 * - `REMOVE`: `oldValue` is the removed element, `position` its former index.
 * - `ADD_MANY` (`EList.addAll` adding two or more elements): `position` is the index of the first
 *   added element, the list's size before. `newValue` is, on a unique list, an array of the added
 *   elements; otherwise, as EMF, the collection passed to `addAll` if it is an array or an `EList`
 *   (possibly the list itself, and possibly changed since), else an array copy of it. The added
 *   elements are always the list's elements from `position` on, right after the operation.
 * - `REMOVE_MANY`: `oldValue` is an array of the removed elements, in their former list order.
 *   From `EList.clear()`, `newValue` and `position` are `undefined`; the array may be empty, with
 *   `wasSet` `false`, when the list was empty. From `EList.removeAll` or merged from several
 *   removals of one operation, `newValue` holds their former indexes; `position` is the first of
 *   them for `removeAll`, while a merged one keeps the position it got from its first two
 *   removals as further ones merge in, as EMF, so read the indexes from `newValue`.
 * - `MOVE`: `oldValue` is the element's former index, `newValue` the element, `position` its new
 *   index.
 */
export interface Notification {
  readonly eventType: NotificationEventType;
  /** The object that changed. */
  readonly notifier: EObject;
  /** The feature that changed; `undefined` only for `CREATE`. */
  readonly feature: EStructuralFeature | undefined;
  readonly oldValue: unknown;
  readonly newValue: unknown;
  /**
   * The list index for `ADD`, `REMOVE`, `ADD_MANY`, `REMOVE_MANY` (see above), `MOVE`, and `SET`
   * and `RESOLVE` in a list; `undefined` otherwise.
   */
  readonly position: number | undefined;
  /**
   * Whether the feature was set (see `EObject.eIsSet()`) before the change. A list counts as set
   * while it holds an element: an `ADD` or `ADD_MANY` into an empty list has `false`, every later
   * one and every `REMOVE`, `REMOVE_MANY` and `MOVE` `true`, except the empty `REMOVE_MANY` of
   * clearing an empty list. A `SET` in a list has `true` for an unsettable feature,
   * otherwise whether the replaced element differs from the feature's default value
   * (`EStructuralFeature.getDefaultValue()`).
   */
  readonly wasSet: boolean;
}
