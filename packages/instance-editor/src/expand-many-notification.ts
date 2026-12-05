import { EList, Notification } from '@typemf/core';

/**
 * The single-element notifications an `ADD_MANY` or `REMOVE_MANY` stands for, in the order the
 * elements were added or removed: the relay and its pairing of a change's two ends work element
 * by element. Other notifications pass through as they are.
 *
 * - `ADD_MANY`: an `ADD` per added element at `position + i`. The elements come from `list`, the
 *   notifier's list at the moment the notification is delivered, which ends with them: on a list
 *   that is not unique, `newValue` is the caller's collection, possibly the list itself.
 * - `REMOVE_MANY` without positions (`clear()`): a `REMOVE` at 0 per element of `oldValue`; an
 *   empty one stands for nothing.
 * - `REMOVE_MANY` with positions (`removeAll`, or merged from several removals): a `REMOVE` at
 *   `positions[i] - i`, each element's index once those before it are gone. Its own `position`
 *   is not read: a merged one keeps the position of its first removal, as EMF.
 *
 * The first notification keeps `wasSet`; the later ones have `wasSet` `true`, the feature being
 * set by then.
 *
 * An `ADD_MANY` is expanded from the list as it is at delivery: a listener that changes the list
 * again earlier in the same delivery would shift what the relay sends. The UI has no such
 * listener.
 */
export function expandManyNotification(notification: Notification, list: EList<unknown> | undefined): Notification[] {
  const single = (eventType: 'ADD' | 'REMOVE', element: unknown, position: number, index: number): Notification => ({
    ...notification,
    eventType,
    oldValue: eventType === 'REMOVE' ? element : undefined,
    newValue: eventType === 'ADD' ? element : undefined,
    position,
    wasSet: index === 0 ? notification.wasSet : true,
  });
  switch (notification.eventType) {
    case 'ADD_MANY': {
      const start = notification.position!;
      const added = list ? list.toArray().slice(start) : [];
      return added.map((element, i) => single('ADD', element, start + i, i));
    }
    case 'REMOVE_MANY': {
      const removed = notification.oldValue as unknown[];
      const positions = Array.isArray(notification.newValue) ? (notification.newValue as number[]) : undefined;
      return removed.map((element, i) => single('REMOVE', element, positions ? positions[i]! - i : 0, i));
    }
    default:
      return [notification];
  }
}
