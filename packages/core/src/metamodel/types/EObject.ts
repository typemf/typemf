import type { Resource } from '../../resource/resource.js';
import { Disposable } from './Disposable.js';
import { EClass } from './EClass.js';
import { EList } from './EList.js';
import { EStructuralFeature } from './EStructuralFeature.js';
import { Notification } from './Notification.js';
import { TreeIterator } from './TreeIterator.js';

/**
 * The reflective interface of every model object, generated or dynamic. Generic tooling such as
 * serializers and editors works against this interface alone.
 */
export interface EObject {
  /** The class describing this object's structure. */
  eClass(): EClass;

  /** The object containing this one through a containment reference, if any. */
  eContainer(): EObject | undefined;

  /** The containment reference of {@link eContainer} that holds this object, if any. */
  eContainingFeature(): EStructuralFeature | undefined;

  /**
   * The resource this object belongs to: the resource whose contents include it or its topmost
   * container, or `undefined` if there is none.
   */
  eResource(): Resource | undefined;

  /**
   * The direct children, across all containment references in feature order.
   *
   * @returns a read-only snapshot; it does not follow later changes.
   */
  eContents(): EList<EObject>;

  /**
   * Every object contained directly or indirectly, in depth-first pre-order, without this object,
   * as a lazy walk: each object's children are read when the walk reaches them, as EMF does.
   * `prune()` skips the children of the object returned last; `[...obj.eAllContents()]` gives an
   * array.
   */
  eAllContents(): TreeIterator<EObject>;

  /**
   * The current value of `feature`. A many-valued feature returns its live list; changes to that
   * list change the model.
   *
   * @throws Error if `feature` is not one of `eClass().getEAllStructuralFeatures()`.
   */
  eGet(feature: EStructuralFeature): unknown;

  /**
   * Sets `feature` to `value`. For a many-valued feature, `value` is an iterable that replaces the
   * list's contents (`undefined` or `null` clears it): as EMF, the list is cleared, then
   * `addAll(value)` is called, notifying a `REMOVE_MANY` (an empty one if the list was empty) and
   * then the additions. `value` is read after the clear, so `eSet(f, eGet(f))` empties the list.
   * Containers and opposite references are updated, and listeners are notified.
   *
   * @throws Error if `feature` is not one of `eClass().getEAllStructuralFeatures()`.
   */
  eSet(feature: EStructuralFeature, value: unknown): void;

  /**
   * Whether `feature` differs from its unset state: a single-valued feature holds a value other
   * than its default, a many-valued feature's list is not empty.
   *
   * @throws Error if `feature` is not one of `eClass().getEAllStructuralFeatures()`.
   */
  eIsSet(feature: EStructuralFeature): boolean;

  /**
   * Unsets `feature`: a single-valued feature returns to its default value, a many-valued feature
   * is cleared. As EMF, a single-valued feature that is `unsettable` notifies `UNSET`, any other a
   * `SET` with its default value (`EStructuralFeature.getDefaultValue()`) as `newValue`, also when
   * it was not set. Ecore's own `eType`, `eGenericType`, `instanceClassName` and `instanceTypeName`
   * are `unsettable` but notify a `SET` to `undefined`, as EMF.
   *
   * @throws Error if `feature` is not one of `eClass().getEAllStructuralFeatures()`.
   */
  eUnset(feature: EStructuralFeature): void;

  /**
   * Whether this object is an unresolved proxy: a placeholder for an object in a document that
   * has not been loaded yet. `ResourceSet.resolve()` finds the object it stands for;
   * `ResourceSet.resolveFeature()` and `resolveAll()` replace it where it is referenced.
   */
  eIsProxy(): boolean;

  /**
   * An identity string `<class name>_<value>` built from the object's ID attribute. Without a set
   * ID attribute, every call returns a new generated value.
   */
  fullId(): string;

  /**
   * Registers `listener` for changes to this object, or only to `feature` if given. Listeners
   * are called synchronously, in registration order, after each operation (an `eSet`, `eUnset` or
   * list method): once it has made all its changes, its notifications are delivered in the order
   * they were made, so the changes to other objects (an old container, the other end of an
   * opposite reference) come before the edited object's own. As EMF, a notification that
   * continues an earlier one of the same object and feature within the operation is merged into
   * it: a child moved to another container gets one `SET` from the old to the new container, and
   * several removals from one list one `REMOVE_MANY`. A listener that changes the model runs a new
   * operation, whose notifications are delivered before the remaining ones. An exception thrown by
   * a listener propagates to the code that made the change, and later listeners are not called.
   * An object is notified only if it had a listener and delivery on when it changed.
   *
   * @returns a handle whose `dispose()` removes the listener.
   */
  onDidChange(listener: (notification: Notification) => void, feature?: EStructuralFeature): Disposable;

  /** Whether listeners are notified of changes; `true` by default. */
  eDeliver(): boolean;

  /**
   * Turns notification of listeners off or on, e.g. while building a large object graph.
   * Containers and opposite references are maintained either way.
   */
  eSetDeliver(deliver: boolean): void;
}
