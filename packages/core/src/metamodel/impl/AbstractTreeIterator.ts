import { TreeIterator } from '../types/TreeIterator.js';

/**
 * An iterator over the children of one object, in the shape of Java's `Iterator`, which
 * {@link AbstractTreeIterator} asks whether there is a next child before it takes it.
 */
export interface ChildIterator<E> {
  /** Whether {@link next} has a child to return. */
  hasNext(): boolean;

  /**
   * The next child.
   *
   * @throws Error if there is none.
   */
  next(): E;
}

/**
 * A lazy pre-order walk over the tree below a root object, without the root itself, as EMF's
 * `AbstractTreeIterator` with `includeRoot` false: a subclass gives the children of an object
 * ({@link getChildren}). It keeps a stack of child iterators instead of recursing, so the depth of
 * the tree is not limited by the call stack, and reads nothing before the first `next()`.
 */
export abstract class AbstractTreeIterator<E> implements TreeIterator<E> {
  /** The child iterators from the root down to the current object; `undefined` before the walk. */
  private stack: ChildIterator<E>[] | undefined;
  /** The children of the object `next()` returned last, which `prune()` drops. */
  private nextPruneIterator: ChildIterator<E> | undefined;

  constructor(private readonly root: E) {}

  /** The children of `object`, read as the walk reaches them. */
  protected abstract getChildren(object: E): ChildIterator<E>;

  next(): IteratorResult<E, undefined> {
    if (!this.hasNext()) return { done: true, value: undefined };
    const stack = this.stack!;
    let current = stack[stack.length - 1]!;
    const result = current.next();
    const children = this.getChildren(result);
    if (children.hasNext()) {
      this.nextPruneIterator = children;
      stack.push(children);
    } else {
      this.nextPruneIterator = undefined;
      // Drops the exhausted iterators, so that the top one has a next object.
      while (!current.hasNext()) {
        stack.pop();
        if (stack.length === 0) break;
        current = stack[stack.length - 1]!;
      }
    }
    return { done: false, value: result };
  }

  prune(): void {
    const pruned = this.nextPruneIterator;
    if (!pruned) return;
    const stack = this.stack!;
    if (stack[stack.length - 1] === pruned) {
      stack.pop();
      while (stack.length > 0 && !stack[stack.length - 1]!.hasNext()) stack.pop();
    }
    // Only once per next().
    this.nextPruneIterator = undefined;
  }

  [Symbol.iterator](): TreeIterator<E> {
    return this;
  }

  private hasNext(): boolean {
    if (!this.stack) {
      const children = this.getChildren(this.root);
      this.stack = [children];
      return children.hasNext();
    }
    return this.stack.length > 0 && this.stack[this.stack.length - 1]!.hasNext();
  }
}
