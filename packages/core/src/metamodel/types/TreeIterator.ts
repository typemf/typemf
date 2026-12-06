/**
 * An iterator over the objects of a tree that can skip the children of the object it returned
 * last, as EMF's `TreeIterator`. It follows the JavaScript iterator protocol, so `for … of`,
 * spreads and `Array.from` work on it; `[...iterator]` gives an array.
 */
export interface TreeIterator<T> extends Iterator<T, undefined> {
  /** Returns the iterator itself, so that it can be used where an iterable is expected. */
  [Symbol.iterator](): TreeIterator<T>;

  /**
   * Skips the children of the object `next()` returned last: the walk goes on with its next
   * sibling. Does nothing before the first `next()`, when called again before the next `next()`,
   * and after an object without children.
   */
  prune(): void;
}
