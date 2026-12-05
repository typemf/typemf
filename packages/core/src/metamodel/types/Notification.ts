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
 *   holds the replaced and the new element, and `position` their index.
 * - `RESOLVE`: `oldValue` is a proxy, `newValue` the object it stood for, which replaced it in the
 *   feature; `position` is its index in a many-valued feature. Not a change of the model: the
 *   reference points to the same object as before (see `ResourceSet.resolveFeature`).
 * - `ADD`: `newValue` is the added element, `position` its index.
 * - `REMOVE`: `oldValue` is the removed element, `position` its former index.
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
  /** The list index for `ADD`, `REMOVE`, `MOVE`, `SET` and `RESOLVE` in a list; `undefined` otherwise. */
  readonly position: number | undefined;
  /**
   * Whether the feature was set (see `EObject.eIsSet()`) before the change. A list counts as set
   * while it holds an element: an `ADD` into an empty list has `false`, every later `ADD` and
   * every `REMOVE` and `MOVE` `true`. A `SET` in a list has `true` for an unsettable feature,
   * otherwise whether the replaced element differs from the feature's default value
   * (`EStructuralFeature.getDefaultValue()`).
   */
  readonly wasSet: boolean;
}
