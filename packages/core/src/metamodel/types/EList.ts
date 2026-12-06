/**
 * An ordered list, the value type of every many-valued feature. The list returned by
 * `EObject.eGet()` for a feature belongs to that object: adding and removing elements updates
 * their containers and opposite references and notifies the owner's listeners.
 *
 * Such a list is unique, as in EMF, when its feature is a reference or an attribute with `unique`
 * set (the default): it takes an element only once. Reference lists are unique even when the
 * reference says `unique="false"`, as in EMF's generated code (EMF's dynamic objects honour it).
 * As in EMF, a list whose opposite is single-valued can hold an object twice when the two ends
 * were out of step (a proxy replaced at one end only): the other end adds without searching.
 * Elements are compared with `Object.is` (`===`, except that `NaN` equals `NaN` and `0` differs
 * from `-0`, as Java's `Double.equals` in EMF), so two `Date` objects with the same time are
 * different elements, unlike in EMF.
 *
 * Indexes must be integers in range; methods that take one throw a `RangeError` otherwise and
 * change nothing.
 *
 * Each method that changes the list is one operation: the owner's listeners, and those of the
 * objects whose containers and opposites it changes, are notified after its last change (see
 * `EObject.onDidChange`).
 */
export interface EList<T> extends Iterable<T> {
  /** Number of elements. */
  size(): number;

  /** Whether the list has no elements. */
  isEmpty(): boolean;

  /**
   * The element at `index`.
   *
   * @throws RangeError if `index` is out of bounds.
   */
  get(index: number): T;

  /**
   * Appends `item`. On a unique list, an element that is already present is not added again.
   *
   * @returns whether `item` was added.
   */
  add(item: T): boolean;

  /**
   * Inserts `item` at `index` (`0` to `size()`), shifting later elements.
   *
   * @throws RangeError if `index` is out of bounds.
   * @throws Error if the list is unique and already contains `item`.
   */
  addAt(index: number, item: T): void;

  /**
   * Appends every element of `items`, in order; a unique list skips those already present and
   * repeated ones. `items` is read before anything is added, so it may be this list (a list that
   * is not unique then holds its elements twice) or a list the elements leave on being added.
   *
   * Notifies one `ADD_MANY` at the former size when it adds two or more elements, an `ADD` when it
   * adds one and nothing when it adds none, as EMF. The `ADD_MANY`'s `newValue` is, on a unique
   * list, a new array of the added elements; otherwise, as EMF, `items` itself if it is an array
   * or an `EList` (it may be this list), and a copy for any other iterable.
   *
   * @returns whether the list changed.
   */
  addAll(items: Iterable<T>): boolean;

  /**
   * Appends `item` without the uniqueness check, with every other side effect of add(). For
   * serializers and editors that restore a list as it was stored, duplicates included, as EMF's
   * `InternalEList.addUnique`. A resource's contents still take a root only once.
   */
  addUnique(item: T): void;

  /**
   * Replaces the element at `index` with `item` and notifies a `SET` with that position. The old
   * element leaves its container and opposite, the new one joins them.
   *
   * @returns the element that was replaced.
   * @throws RangeError if `index` is out of bounds.
   * @throws Error if the list is unique and contains `item` at another index.
   */
  set(index: number, item: T): T;

  /** Removes the first occurrence of `item`. Returns whether it was present. */
  remove(item: T): boolean;

  /**
   * Removes and returns the element at `index`.
   *
   * @throws RangeError if `index` is out of bounds.
   */
  removeAt(index: number): T;

  /**
   * Removes every occurrence of every element of `items` (compared with `Object.is`); `items` is
   * read first, so it may be this list. Notifies one `REMOVE_MANY` when it removes two or more
   * elements, with their former indexes in `newValue` and the first of them as `position`; a
   * `REMOVE` when it removes one, nothing when it removes none, as EMF.
   *
   * @returns whether the list changed.
   */
  removeAll(items: Iterable<T>): boolean;

  /**
   * Removes every element, with the same side effects as removing each one. Notifies one
   * `REMOVE_MANY` without positions, a `REMOVE` at 0 for a single element, and an empty
   * `REMOVE_MANY` with `wasSet` `false` when the list was empty, as EMF.
   */
  clear(): void;

  /**
   * Moves the element at `fromIndex` to `toIndex`, shifting the elements between them, and
   * notifies a single `MOVE`. The arguments are in the opposite order to EMF's
   * `move(newPosition, oldPosition)`.
   *
   * @returns the moved element.
   * @throws RangeError if `fromIndex` or `toIndex` is out of bounds.
   */
  move(fromIndex: number, toIndex: number): T;

  /** Whether `item` is in the list (compared with `Object.is`). */
  contains(item: T): boolean;

  /** Index of the first occurrence of `item`, or -1 if absent. */
  indexOf(item: T): number;

  /** A copy of the elements as a plain array. Changing it doesn't affect the list. */
  toArray(): T[];

  /** The first element matching `predicate`, like Array.prototype.find. */
  find(predicate: (item: T) => boolean): T | undefined;

  /** Whether any element matches `predicate`, like Array.prototype.some. */
  some(predicate: (item: T) => boolean): boolean;

  /** Whether every element matches `predicate`, like Array.prototype.every. */
  every(predicate: (item: T) => boolean): boolean;

  /** The matching elements as a new plain array, like Array.prototype.filter. */
  filter(predicate: (item: T) => boolean): T[];

  /** The mapped elements as a new plain array, like Array.prototype.map. */
  map<U>(fn: (item: T) => U): U[];

  /** Calls `fn` for each element in order, like Array.prototype.forEach. */
  forEach(fn: (item: T, index: number) => void): void;
}
