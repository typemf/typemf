import { EObject, isEReference, Notification } from '@typemf/core';
import { encodeAttributeValue } from '@typemf/json';
import { ApplyEditRequest, WireValue } from './host-message-protocol.js';
import { WebviewObjectRegistry } from './webview-object-registry.js';

function encodeWireValue(
  value: unknown,
  feature: Notification['feature'],
  registry: WebviewObjectRegistry
): WireValue | undefined {
  if (value === undefined) return undefined;
  if (feature && isEReference(feature)) {
    const id = registry.hostIdFor(value as EObject);
    // Should not normally happen for a real edit on a genuinely reconstructed object - but if it
    // does (e.g. a value the webview created locally, never itself sent by the host), there is
    // nothing meaningful to reference on the host side, so the whole notification is dropped
    // (see relayNotification's own undefined-return handling), not sent with a broken reference.
    return id === undefined ? undefined : { ref: id };
  }
  return { primitive: encodeAttributeValue(value, feature!) };
}

/**
 * Translates one already-happened local Notification into the ApplyEditRequest asking the host
 * to replay the equivalent change on the real object - or undefined if it can't or shouldn't be
 * relayed at all (an event type the relay never sends, a notifier/feature this
 * registry has no host id for, or a reference value with nothing to reference on the host side).
 *
 * `requestId` is the caller's own to mint (see host-message-uri-converter.ts's own
 * request/response correlation pattern - the same shape reused here for edits, not a new one).
 */
/**
 * A relayNotification outcome that isn't a real ApplyEditRequest: either a genuinely expected,
 * silent no-op (an event type the relay never sends, see EditRelay.asSingleEdits), or a real
 * problem worth surfacing (the edit happened locally but there is nothing to tell the host to
 * apply it to/with, or no way to encode the value at all) - see RelayFailure's own reason field
 * for which. Kept as a distinct return shape from `undefined`-meaning-only-"skip silently", so
 * the caller (EditRelay.send) can tell the two apart and only surface the latter.
 */
export interface RelayFailure {
  reason: string;
}

export function relayNotification(
  notification: Notification,
  registry: WebviewObjectRegistry,
  requestId: string
): ApplyEditRequest | RelayFailure | undefined {
  if (
    notification.eventType !== 'SET' &&
    notification.eventType !== 'UNSET' &&
    notification.eventType !== 'ADD' &&
    notification.eventType !== 'REMOVE' &&
    notification.eventType !== 'MOVE'
  ) {
    return undefined; // RESOLVE, CREATE; EditRelay expands ADD_MANY and REMOVE_MANY first
  }

  const objectId = registry.hostIdFor(notification.notifier);
  const featureId = notification.feature ? registry.hostIdFor(notification.feature) : undefined;
  if (!objectId || !featureId) {
    return {
      reason: `Could not relay an edit: this editor has no host-side id for the edited object or its feature (feature '${notification.feature?.getName() ?? '(unknown)'}'). The change was applied locally but not sent to the real document.`,
    };
  }
  const feature = notification.feature;
  const cannotEncode = (): RelayFailure => ({
    reason: `Could not relay an edit to feature '${feature?.getName() ?? '(unknown)'}': a value of the change could not be encoded. The change was applied locally but not sent to the real document.`,
  });

  // A change of a list entry names it by its position and the element the webview found there:
  // REMOVE by the removed element, MOVE by the moved one (its former index in oldPosition), a SET
  // in a list by the replaced one (in oldValue). The host checks that it finds the same element
  // there, so a list holding a value twice is changed at the right entry.
  const inList = notification.position !== undefined && feature?.isMany() === true;
  const rawValue = notification.eventType === 'REMOVE' ? notification.oldValue : notification.newValue;
  // A SET of a reference to undefined or null leaves no value behind: the host replays it as the
  // UNSET it amounts to. A SET of an attribute to undefined that reaches this point left the
  // attribute set without a value (EMF's NIL, #51; EditRelay sends one that unsets as UNSET): it
  // is sent without a value, and the host replays it as eSet(feature, undefined).
  const noValue = notification.eventType === 'SET' && !inList && (rawValue === undefined || rawValue === null);
  const clears = noValue && isEReference(feature);
  const eventType = clears ? 'UNSET' : notification.eventType;
  const value = eventType === 'UNSET' || noValue ? undefined : encodeWireValue(rawValue, feature, registry);
  if (eventType !== 'UNSET' && !noValue && value === undefined) return cannotEncode();

  const request: ApplyEditRequest = {
    type: 'typemf/applyEdit',
    requestId,
    objectId,
    featureId,
    eventType,
    value,
    position: notification.position,
  };
  if (eventType === 'SET' && inList) {
    request.oldValue = encodeWireValue(notification.oldValue, feature, registry);
    if (request.oldValue === undefined) return cannotEncode();
  }
  if (eventType === 'MOVE') request.oldPosition = notification.oldValue as number;
  return request;
}
