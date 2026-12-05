import { describe, expect, it } from 'vitest';
import { NotificationChain } from '../impl/NotificationChain.js';
import { Notification, NotificationEventType } from '../types/Notification.js';
import { EObject } from '../types/EObject.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';

// The chain compares notifiers and features by identity only. Plain stand-ins keep a failure's
// diff small: printing real model objects walks the whole metamodel.
const name = { name: 'name' } as unknown as EStructuralFeature;
const classifiers = { name: 'eClassifiers' } as unknown as EStructuralFeature;
const a = { name: 'a' } as unknown as EObject;
const b = { name: 'b' } as unknown as EObject;

function n(
  eventType: NotificationEventType,
  notifier: EObject,
  feature: EStructuralFeature,
  oldValue: unknown,
  newValue: unknown,
  position: number | undefined,
  wasSet = true
): Notification {
  return { eventType, notifier, feature, oldValue, newValue, position, wasSet };
}

function chainOf(...notifications: Notification[]): readonly Notification[] {
  const chain = new NotificationChain();
  for (const notification of notifications) chain.add(notification);
  return chain.entries;
}

describe('NotificationChain (#102): merges as EMF’s NotificationImpl.merge', () => {
  it('merges SET and UNSET of the same feature: the first old value, wasSet and position, the last new value', () => {
    expect(chainOf(n('SET', a, name, 'x', 'y', undefined, false), n('SET', a, name, 'y', 'z', undefined))).toEqual([
      n('SET', a, name, 'x', 'z', undefined, false),
    ]);
    expect(
      chainOf(n('UNSET', a, name, 'x', undefined, undefined), n('SET', a, name, undefined, 'z', undefined))
    ).toEqual([n('SET', a, name, 'x', 'z', undefined)]);
    expect(chainOf(n('SET', a, name, 'x', 'y', undefined), n('UNSET', a, name, 'y', undefined, undefined))).toEqual([
      n('SET', a, name, 'x', undefined, undefined),
    ]);
    expect(
      chainOf(n('UNSET', a, name, 'x', undefined, undefined), n('UNSET', a, name, undefined, undefined, undefined))
    ).toEqual([n('UNSET', a, name, 'x', undefined, undefined)]);
  });

  it('merges two REMOVEs into one REMOVE_MANY with the former positions', () => {
    expect(
      chainOf(n('REMOVE', a, classifiers, 'p', undefined, 1), n('REMOVE', a, classifiers, 'q', undefined, 2))
    ).toEqual([n('REMOVE_MANY', a, classifiers, ['p', 'q'], [1, 3], 1)]);
    expect(
      chainOf(n('REMOVE', a, classifiers, 'p', undefined, 1), n('REMOVE', a, classifiers, 'q', undefined, 1))
    ).toEqual([n('REMOVE_MANY', a, classifiers, ['p', 'q'], [1, 2], 1)]);
    expect(
      chainOf(n('REMOVE', a, classifiers, 'p', undefined, 3), n('REMOVE', a, classifiers, 'q', undefined, 0))
    ).toEqual([n('REMOVE_MANY', a, classifiers, ['q', 'p'], [0, 3], 0)]);
  });

  it('adds a REMOVE to a REMOVE_MANY at its former position; the position stays the earlier one (Q-102-11)', () => {
    const removeMany = n('REMOVE_MANY', a, classifiers, ['p', 'q'], [1, 3], 1);
    expect(chainOf(removeMany, n('REMOVE', a, classifiers, 'r', undefined, 0))).toEqual([
      n('REMOVE_MANY', a, classifiers, ['r', 'p', 'q'], [0, 1, 3], 1),
    ]);
    // 1 <= 1 shifts to 2, 3 > 2 stops: former position 2.
    expect(chainOf(removeMany, n('REMOVE', a, classifiers, 'r', undefined, 1))).toEqual([
      n('REMOVE_MANY', a, classifiers, ['p', 'r', 'q'], [1, 2, 3], 1),
    ]);
    // 1 <= 2 shifts to 3, 3 <= 3 shifts to 4.
    expect(chainOf(removeMany, n('REMOVE', a, classifiers, 'r', undefined, 2))).toEqual([
      n('REMOVE_MANY', a, classifiers, ['p', 'q', 'r'], [1, 3, 4], 1),
    ]);
  });

  it('leaves a REMOVE_MANY without positions (from clear) unmerged', () => {
    const cleared = n('REMOVE_MANY', a, classifiers, ['p'], undefined, undefined);
    const removed = n('REMOVE', a, classifiers, 'q', undefined, 0);
    expect(chainOf(cleared, removed)).toEqual([cleared, removed]);
  });

  it('never merges ADD, ADD_MANY, MOVE and RESOLVE, nor another object or feature', () => {
    const adds = [n('ADD', a, classifiers, undefined, 'p', 0), n('ADD', a, classifiers, undefined, 'q', 1)];
    expect(chainOf(...adds)).toEqual(adds);
    const addMany = [
      n('ADD_MANY', a, classifiers, undefined, ['p'], 0),
      n('ADD_MANY', a, classifiers, undefined, ['q'], 1),
    ];
    expect(chainOf(...addMany)).toEqual(addMany);
    const moves = [n('MOVE', a, classifiers, 0, 'p', 1), n('MOVE', a, classifiers, 1, 'p', 0)];
    expect(chainOf(...moves)).toEqual(moves);
    const resolves = [n('RESOLVE', a, classifiers, 'x', 'p', 0), n('RESOLVE', a, classifiers, 'y', 'q', 1)];
    expect(chainOf(...resolves)).toEqual(resolves);
    const others = [n('SET', a, name, 'x', 'y', undefined), n('SET', b, name, 'x', 'y', undefined)];
    expect(chainOf(...others)).toEqual(others);
    const removeThenSet = [n('REMOVE', a, classifiers, 'p', undefined, 0), n('SET', a, classifiers, 'q', 'r', 0)];
    expect(chainOf(...removeThenSet)).toEqual(removeThenSet);
  });

  it('merges into the latest entry of the same object and feature, past entries of others', () => {
    expect(
      chainOf(
        n('SET', a, name, 'x', 'y', undefined),
        n('SET', b, name, 'u', 'v', undefined),
        n('SET', a, name, 'y', 'z', undefined)
      )
    ).toEqual([n('SET', a, name, 'x', 'z', undefined), n('SET', b, name, 'u', 'v', undefined)]);
  });

  it('merges only into the latest entry of the same object and feature: a REMOVE after an ADD stays apart', () => {
    const notifications = [
      n('REMOVE', a, classifiers, 'p', undefined, 0),
      n('ADD', a, classifiers, undefined, 'q', 2),
      n('REMOVE', a, classifiers, 'r', undefined, 0),
    ];
    expect(chainOf(...notifications)).toEqual(notifications);
    const sets = [
      n('SET', a, name, 'x', 'y', undefined),
      n('UNSET', a, classifiers, 'p', undefined, undefined),
      n('SET', a, name, 'y', 'z', undefined),
    ];
    expect(chainOf(...sets)).toEqual([
      n('SET', a, name, 'x', 'z', undefined),
      n('UNSET', a, classifiers, 'p', undefined, undefined),
    ]);
  });

  it('does not merge two SETs in a list at different indexes', () => {
    const sets = [n('SET', a, classifiers, 'p', 'x', 0), n('SET', a, classifiers, 'q', 'y', 1)];
    expect(chainOf(...sets)).toEqual(sets);
    expect(chainOf(n('SET', a, classifiers, 'p', 'x', 1), n('SET', a, classifiers, 'x', 'y', 1))).toEqual([
      n('SET', a, classifiers, 'p', 'y', 1),
    ]);
  });

  it('does not change the notifications it was given', () => {
    const first = n('SET', a, name, 'x', 'y', undefined);
    chainOf(first, n('SET', a, name, 'y', 'z', undefined));
    expect(first.newValue).toBe('y');
  });
});
