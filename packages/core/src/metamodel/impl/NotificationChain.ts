import { Notification } from '../types/Notification.js';

/** The chain of the operation running now, if any (see `runInNotificationChain`). */
let currentChain: NotificationChain | undefined;

/** What the chain needs of a notifier: `EObjectImpl`, without importing its module. */
interface Notifier {
  eNotificationRequired(): boolean;
  eNotify(notification: Notification): void;
}

/**
 * @internal Hands over `notification` of a change that has happened, as EMF's code does with a
 * `NotificationChain`: nothing if its notifier needs no notification (`eNotificationRequired()`),
 * otherwise, while an operation runs (`runInNotificationChain`), added to the operation's chain
 * and delivered after its last change, else delivered at once by the notifier's `eNotify`. Called
 * by lists and by `EObjectImpl.eAddNotification`, never by `eNotify`, so an override of `eNotify`
 * sees each delivered notification once.
 */
export function handOverNotification(notification: Notification): void {
  const notifier = notification.notifier as unknown as Notifier;
  if (!notifier.eNotificationRequired()) return;
  if (currentChain) currentChain.add(notification);
  else notifier.eNotify(notification);
}

/**
 * @internal Runs `change` and delivers the notifications collected meanwhile, after its last
 * change; a nested call joins the outer one. See `EObjectImpl.eRunInChain`, which lists and
 * generated code call. Here, not in `EObjectImpl`, so that `BasicEList` needs no import of
 * `EObjectImpl`'s module, which imports it.
 */
export function runInNotificationChain<T>(change: () => T): T {
  if (currentChain) return change();
  const chain = new NotificationChain();
  currentChain = chain;
  let result: T;
  try {
    result = change();
  } finally {
    currentChain = undefined;
  }
  // As EMF's NotificationChainImpl.dispatch: each notifier's eNotify, once per merged
  // notification, which delivers only if delivery is still on and a listener still registered.
  for (const notification of chain.entries) {
    (notification.notifier as unknown as Notifier).eNotify(notification);
  }
  return result;
}

/**
 * @internal The notifications of one operation, collected while it changes the model and delivered
 * after its last change (see `EObjectImpl.eRunInChain`), as EMF's `NotificationChainImpl`. A
 * notification that continues an earlier one in the chain is merged into it (see
 * {@link mergeNotifications}); otherwise it is appended.
 */
export class NotificationChain {
  private readonly list: Notification[] = [];

  /** The collected notifications, in the order they are delivered. */
  get entries(): readonly Notification[] {
    return this.list;
  }

  /**
   * Merges `notification` into the latest entry of the same object and feature, if that entry
   * takes it, or appends it. Only the latest: merging past a later `ADD`, `MOVE` or `SET` of the
   * same list would report the changes out of order (`remove(a)`, `add(b)`, `remove(c)`). EMF's
   * `NotificationChainImpl.add` tries every entry, but its operations never put such a pair in
   * one chain, so the results agree.
   */
  add(notification: Notification): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const entry = this.list[i]!;
      if (entry.notifier !== notification.notifier || entry.feature !== notification.feature) continue;
      const merged = mergeNotifications(entry, notification);
      if (merged) {
        this.list[i] = merged;
        return;
      }
      break;
    }
    this.list.push(notification);
  }
}

/**
 * @internal The notification that reports `earlier` and `later` together, or `undefined` if they
 * do not merge, as EMF's `NotificationImpl.merge`. Both must come from the same object and feature:
 * - `SET` or `UNSET`, then `SET` or `UNSET`: one notification from the old value of `earlier` to
 *   the new value of `later`, with the `wasSet` and `position` of `earlier`; a `SET` if `later` is
 *   one, otherwise the event type of `earlier`. Two `SET`s in a list merge only at the same index
 *   (EMF does not compare them; its operations never set two indexes of a list in one chain).
 * - `REMOVE`, then `REMOVE`: one `REMOVE_MANY` with the removed elements and their former
 *   positions in `newValue`, in list order; `position` is the smaller of the two.
 * - `REMOVE_MANY` with positions (from `removeAll` or merged), then `REMOVE`: the element is
 *   inserted at its former position; `position` stays that of `earlier`. A `REMOVE_MANY` from
 *   `clear()` has no positions and takes nothing.
 *
 * `ADD`, `ADD_MANY`, `MOVE` and `RESOLVE` never merge.
 */
export function mergeNotifications(earlier: Notification, later: Notification): Notification | undefined {
  if (earlier.notifier !== later.notifier || earlier.feature !== later.feature) return undefined;
  switch (earlier.eventType) {
    case 'SET':
    case 'UNSET':
      if (later.eventType !== 'SET' && later.eventType !== 'UNSET') return undefined;
      if (earlier.position !== later.position) return undefined;
      return {
        ...earlier,
        eventType: later.eventType === 'SET' ? 'SET' : earlier.eventType,
        newValue: later.newValue,
      };
    case 'REMOVE': {
      if (later.eventType !== 'REMOVE') return undefined;
      const first = earlier.position!;
      const second = later.position!;
      return first <= second
        ? {
            ...earlier,
            eventType: 'REMOVE_MANY',
            oldValue: [earlier.oldValue, later.oldValue],
            newValue: [first, second + 1],
          }
        : {
            ...earlier,
            eventType: 'REMOVE_MANY',
            oldValue: [later.oldValue, earlier.oldValue],
            newValue: [second, first],
            position: second,
          };
    }
    case 'REMOVE_MANY': {
      if (later.eventType !== 'REMOVE' || !Array.isArray(earlier.newValue)) return undefined;
      const positions = earlier.newValue as number[];
      const removed = [...(earlier.oldValue as unknown[])];
      // `later.position` counts without the elements removed before; each earlier position at or
      // before it shifts it on by one.
      let position = later.position!;
      let index = 0;
      while (index < positions.length && positions[index]! <= position) {
        index++;
        position++;
      }
      removed.splice(index, 0, later.oldValue);
      return {
        ...earlier,
        oldValue: removed,
        newValue: [...positions.slice(0, index), position, ...positions.slice(index)],
      };
    }
    default:
      return undefined;
  }
}
