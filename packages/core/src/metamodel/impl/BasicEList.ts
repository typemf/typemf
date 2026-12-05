import { EList } from '../types/EList.js';
import { EObject } from '../types/EObject.js';
import { EReference } from '../types/EReference.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import type { EObjectImpl } from './EObjectImpl.js';
import { handOverNotification, runInNotificationChain } from './NotificationChain.js';

/**
 * An array-backed {@link EList}. Constructed with an owner and a feature, it is that feature's
 * value: adding and removing elements updates containers and opposite references (see
 * `EObjectImpl.eDidAdd`/`eDidRemove`) and notifies the owner's listeners. Each change but `move`
 * runs as one operation (`runInNotificationChain`): its notifications are delivered after its
 * last change. It is unique when its feature is a reference or a unique attribute; a list without
 * a feature takes duplicates.
 */
export class BasicEList<T> implements EList<T> {
  private readonly items: T[] = [];

  constructor(
    private readonly owner?: EObjectImpl,
    private readonly feature?: EStructuralFeature,
    initial?: Iterable<T>
  ) {
    if (initial) {
      for (const item of initial) this.add(item);
    }
  }

  size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  get(index: number): T {
    this.checkIndex(index, this.items.length);
    return this.items[index] as T;
  }

  add(item: T): boolean {
    return this.inChain(() => {
      if (this.isUnique() && this.contains(item)) return false;
      this.append(item);
      return true;
    });
  }

  addAt(index: number, item: T): void {
    this.checkIndex(index, this.items.length + 1);
    if (this.isUnique() && this.contains(item)) throw duplicateError();
    this.inChain(() => {
      const wasSet = this.items.length > 0;
      this.items.splice(index, 0, item);
      this.onAdded(item, index, wasSet);
    });
  }

  addAll(items: Iterable<T>): boolean {
    return this.inChain(() => {
      // The argument itself is what a non-unique list reports, as EMF; it may be this very list.
      const given = Array.isArray(items) || items instanceof BasicEList ? items : undefined;
      // Copied first: `items` may be this list, or a list that adding takes elements from.
      const copy = [...items];
      const added = this.isUnique() ? this.nonDuplicates(copy) : copy;
      if (added.length === 0) return false;
      if (added.length === 1) {
        this.append(added[0] as T);
        return true;
      }
      const position = this.items.length;
      // One by one: a spread of a caller-sized array exceeds the engine's argument limit.
      for (const item of added) this.items.push(item);
      if (!this.owner) return true;
      for (const item of added) this.owner.eDidAdd(this.feature, item);
      if (this.feature) {
        handOverNotification({
          eventType: 'ADD_MANY',
          notifier: this.owner,
          feature: this.feature,
          oldValue: undefined,
          newValue: this.isUnique() ? added : (given ?? copy),
          position,
          wasSet: position > 0,
        });
      }
      return true;
    });
  }

  addUnique(item: T): void {
    this.inChain(() => this.append(item));
  }

  set(index: number, item: T): T {
    this.checkIndex(index, this.items.length);
    if (this.isUnique()) {
      const currentIndex = this.indexOf(item);
      if (currentIndex !== -1 && currentIndex !== index) throw duplicateError();
    }
    return this.inChain(() => {
      const old = this.items[index] as T;
      this.items[index] = item;
      this.onSet(old, item, index);
      return old;
    });
  }

  remove(item: T): boolean {
    return this.inChain(() => {
      const index = this.indexOf(item);
      if (index === -1) return false;
      this.items.splice(index, 1);
      this.onRemoved(item, index);
      return true;
    });
  }

  removeAt(index: number): T {
    this.checkIndex(index, this.items.length);
    return this.inChain(() => {
      const [item] = this.items.splice(index, 1) as [T];
      this.onRemoved(item, index);
      return item;
    });
  }

  removeAll(items: Iterable<T>): boolean {
    return this.inChain(() => {
      // Copied first: `items` may be this very list.
      const targets = [...items];
      const positions: number[] = [];
      const removed: T[] = [];
      this.items.forEach((item, index) => {
        if (targets.some((target) => Object.is(target, item))) {
          positions.push(index);
          removed.push(item);
        }
      });
      if (removed.length === 0) return false;
      for (let i = positions.length - 1; i >= 0; i--) this.items.splice(positions[i]!, 1);
      if (removed.length === 1) {
        this.onRemoved(removed[0] as T, positions[0]!);
        return true;
      }
      this.onRemovedMany(removed, positions, positions[0]);
      return true;
    });
  }

  clear(): void {
    this.inChain(() => {
      const removed = this.items.splice(0, this.items.length);
      if (removed.length === 1) this.onRemoved(removed[0] as T, 0);
      else this.onRemovedMany(removed, undefined, undefined);
    });
  }

  move(fromIndex: number, toIndex: number): T {
    const item = this.get(fromIndex);
    this.checkIndex(toIndex, this.items.length);
    this.items.splice(fromIndex, 1);
    this.items.splice(toIndex, 0, item);
    this.onMoved(item, fromIndex, toIndex);
    return item;
  }

  contains(item: T): boolean {
    return this.indexOf(item) !== -1;
  }

  /** Compares with `Object.is`, as Java's `equals` does for numbers: `NaN` finds `NaN`, `0` not `-0`. */
  indexOf(item: T): number {
    return this.items.findIndex((candidate) => Object.is(candidate, item));
  }

  toArray(): T[] {
    return [...this.items];
  }

  find(predicate: (item: T) => boolean): T | undefined {
    return this.items.find(predicate);
  }

  some(predicate: (item: T) => boolean): boolean {
    return this.items.some(predicate);
  }

  every(predicate: (item: T) => boolean): boolean {
    return this.items.every(predicate);
  }

  filter(predicate: (item: T) => boolean): T[] {
    return this.items.filter(predicate);
  }

  map<U>(fn: (item: T) => U): U[] {
    return this.items.map(fn);
  }

  forEach(fn: (item: T, index: number) => void): void {
    this.items.forEach(fn);
  }

  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }

  /**
   * @internal Adds without containment, opposite or notification side effects. A reference list
   * takes an element only once, as the opposite bookkeeping that calls this expects.
   */
  basicAdd(item: T): void {
    if (this.feature && isReference(this.feature) && this.contains(item)) return;
    this.items.push(item);
  }

  /**
   * @internal Replaces the element at `index` without containment, opposite, uniqueness or
   * notification side effects, as replacing a resolved proxy needs (see
   * `ResourceSet.resolveFeature`). Returns the element it replaced.
   *
   * @throws RangeError if `index` is out of bounds.
   */
  basicSet(index: number, item: T): T {
    const old = this.get(index);
    this.items[index] = item;
    return old;
  }

  /** @internal Removes without containment, opposite or notification side effects. */
  basicRemove(item: T): boolean {
    const index = this.indexOf(item);
    if (index === -1) return false;
    this.items.splice(index, 1);
    return true;
  }

  /**
   * Whether the list takes an element only once: a reference list always (as EMF's generated
   * code, whatever the reference's `unique` says), an attribute list when the attribute is unique,
   * a list without a feature never.
   */
  private isUnique(): boolean {
    if (!this.feature) return false;
    return isReference(this.feature) || this.feature.isUnique();
  }

  /** Runs `change` as one operation of the owner's model (see `EObjectImpl.eRunInChain`). */
  private inChain<R>(change: () => R): R {
    return this.owner ? runInNotificationChain(change) : change();
  }

  /**
   * The elements of `items` a unique list takes: those not in the list yet, each once, in their
   * order, as EMF's `getNonDuplicates`.
   */
  private nonDuplicates(items: T[]): T[] {
    const result: T[] = [];
    for (const item of items) {
      if (this.contains(item) || result.some((taken) => Object.is(taken, item))) continue;
      result.push(item);
    }
    return result;
  }

  private append(item: T): void {
    const wasSet = this.items.length > 0;
    this.items.push(item);
    this.onAdded(item, this.items.length - 1, wasSet);
  }

  /** @throws RangeError unless `index` is an integer in `0..size - 1`. */
  private checkIndex(index: number, size: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= size) {
      throw new RangeError(`EList index ${index} out of bounds (size ${this.items.length})`);
    }
  }

  /**
   * Notifies an `ADD`. `wasSet` is whether the list held an element before the add: a list
   * counts as set while it is non-empty, as `EObject.eIsSet()` and EMF's `NotifyingListImpl`.
   */
  private onAdded(item: T, position: number, wasSet: boolean): void {
    if (!this.owner) return;
    this.owner.eDidAdd(this.feature, item);
    if (this.feature) {
      handOverNotification({
        eventType: 'ADD',
        notifier: this.owner,
        feature: this.feature,
        oldValue: undefined,
        newValue: item,
        position,
        wasSet,
      });
    }
  }

  private onRemoved(item: T, position: number): void {
    if (!this.owner) return;
    this.owner.eDidRemove(this.feature, item);
    if (this.feature) {
      handOverNotification({
        eventType: 'REMOVE',
        notifier: this.owner,
        feature: this.feature,
        oldValue: item,
        newValue: undefined,
        position,
        wasSet: true,
      });
    }
  }

  /**
   * Releases the `removed` elements, in list order, then notifies one `REMOVE_MANY`, as EMF's
   * `NotifyingListImpl`: `positions` holds their former indexes (`removeAll`), or is `undefined`
   * (`clear()`, which may have removed nothing: `wasSet` is then `false`).
   */
  private onRemovedMany(removed: T[], positions: number[] | undefined, position: number | undefined): void {
    if (!this.owner) return;
    for (const item of removed) this.owner.eDidRemove(this.feature, item);
    if (!this.feature) return;
    handOverNotification({
      eventType: 'REMOVE_MANY',
      notifier: this.owner,
      feature: this.feature,
      oldValue: removed,
      newValue: positions,
      position,
      wasSet: removed.length > 0,
    });
  }

  /**
   * Hands containment and opposites over from `old` to `item`, then notifies a `SET`. Its `wasSet`
   * follows EMF's `NotificationImpl.wasSet()`: always `true` for an unsettable feature, otherwise
   * whether `old` differs from the feature's default value (`EStructuralFeature.getDefaultValue()`,
   * `undefined` without a `defaultValueLiteral`).
   */
  private onSet(old: T, item: T, position: number): void {
    if (!this.owner) return;
    if (item !== old) {
      this.owner.eDidRemove(this.feature, old);
      this.owner.eDidAdd(this.feature, item);
    }
    // Only when delivered: the default value may need a conversion from its literal.
    if (this.feature && this.owner.eNotificationRequired()) {
      handOverNotification({
        eventType: 'SET',
        notifier: this.owner,
        feature: this.feature,
        oldValue: old,
        newValue: item,
        position,
        wasSet: this.feature.isUnsettable() || differsFromDefault(old, this.feature.getDefaultValue()),
      });
    }
  }

  /**
   * Notifies a `MOVE`; the element stays in the list, so containers and opposites are unchanged.
   * The order changed, though, so values computed from it are stale.
   */
  private onMoved(item: T, fromIndex: number, toIndex: number): void {
    if (!this.owner) return;
    this.owner.eDidMove();
    if (!this.feature) return;
    handOverNotification({
      eventType: 'MOVE',
      notifier: this.owner,
      feature: this.feature,
      oldValue: fromIndex,
      newValue: item,
      position: toIndex,
      wasSet: true,
    });
  }
}

function isReference(feature: EStructuralFeature): feature is EReference {
  return 'isContainment' in feature;
}

/**
 * Whether `value` differs from a feature's default value, as EMF's `NotificationImpl.wasSet()`
 * compares them; `null` and `undefined` count as the same value.
 */
function differsFromDefault(value: unknown, defaultValue: unknown): boolean {
  const isNone = (v: unknown) => v === null || v === undefined;
  if (isNone(defaultValue)) return !isNone(value);
  return !Object.is(value, defaultValue);
}

/** The error EMF throws for a duplicate inserted into a unique list at an index. */
function duplicateError(): Error {
  return new Error("The 'no duplicates' constraint is violated");
}

// Re-exported so callers can type-annotate against the interface without a
// second import.
export type { EObject };
