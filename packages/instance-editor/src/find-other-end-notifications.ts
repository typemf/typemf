import { EObject, EReference, isEReference, Notification } from '@typemf/core';

/** One end of a bidirectional link that a notification reports as made or broken. */
interface LinkChange {
  source: EObject;
  feature: EReference;
  target: EObject;
  linked: boolean;
}

function isObject(value: unknown): value is EObject {
  return typeof value === 'object' && value !== null;
}

/** The links that `notification` makes or breaks through a reference with an opposite. */
function linkChanges(notification: Notification): LinkChange[] {
  const feature = notification.feature;
  if (!feature || !isEReference(feature) || !feature.getEOpposite()) return [];
  const changes: LinkChange[] = [];
  const add = (target: unknown, linked: boolean): void => {
    if (isObject(target)) changes.push({ source: notification.notifier, feature, target, linked });
  };
  switch (notification.eventType) {
    case 'ADD':
      add(notification.newValue, true);
      break;
    case 'REMOVE':
      add(notification.oldValue, false);
      break;
    case 'SET':
    case 'UNSET':
      add(notification.oldValue, false);
      add(notification.newValue, true);
      break;
  }
  return changes;
}

/** Whether `a` and `b` report the same link change, seen from its two ends. */
function areOppositeEnds(a: LinkChange, b: LinkChange): boolean {
  return (
    a.linked === b.linked &&
    a.source === b.target &&
    a.target === b.source &&
    (a.feature.getEOpposite() === b.feature || b.feature.getEOpposite() === a.feature)
  );
}

/**
 * The indexes of the notifications in `batch` that only report the other end of a change another
 * notification in `batch` reports too.
 *
 * Changing one end of a reference with an opposite makes the core update the other end as well,
 * and both ends notify: removing a parameter from `EOperation.eParameters` also sets the
 * parameter's `eOperation` to nothing. The host applies the opposite itself, so relaying both ends
 * would apply the change twice, and an end such as a cleared back-link cannot always be relayed at
 * all. Of each such pair, the end kept is the one the user edited:
 * - the containment end rather than the container back-link, which the editor never edits;
 * - otherwise the later notification, because the core notifies the other end first, while it is
 *   still making the change the user asked for.
 */
export function findOtherEndNotifications(batch: readonly Notification[]): Set<number> {
  const changes = batch.map(linkChanges);
  const otherEnds = new Set<number>();
  for (let i = 0; i < batch.length; i++) {
    for (let j = i + 1; j < batch.length; j++) {
      const paired = changes[i]!.some((a) => changes[j]!.some((b) => areOppositeEnds(a, b)));
      if (!paired) continue;
      const iIsBackLink = (batch[i]!.feature as EReference).isContainer();
      const jIsBackLink = (batch[j]!.feature as EReference).isContainer();
      otherEnds.add(jIsBackLink && !iIsBackLink ? j : i);
    }
  }
  return otherEnds;
}
