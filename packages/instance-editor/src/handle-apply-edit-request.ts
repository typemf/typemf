import { EList, EObject, EStructuralFeature, Resource } from '@typemf/core';
import { decodeAttributeValue, encodeAttributeValue } from '@typemf/json';
import { ApplyEditError, ApplyEditRequest, ApplyEditResponse, WireValue } from './host-message-protocol.js';
import { ObjectIdMap } from './object-id-map.js';
import { ProxyResolutions } from './proxy-resolutions.js';
import { readOnlyReason } from './read-only-reason.js';
import { applyAsUndoableEdit, UndoableEdit } from './undoable-edit.js';

function decode(value: WireValue | undefined, feature: EStructuralFeature, objectIds: ObjectIdMap): unknown {
  if (!value) return undefined;
  if ('ref' in value) {
    const target = objectIds.objectFor(value.ref);
    if (!target) throw new Error(`No object known for referenced id '${value.ref}'.`);
    return target;
  }
  return decodeAttributeValue(value.primitive, feature);
}

/**
 * Checks that `list` holds `expected`, as the webview sent it, at `index`: the entry the webview
 * changed. An attribute value is compared in its wire form, since decoding makes a new `Date` or
 * byte array that no element is identical to. A reference matches its target, or a proxy of the
 * document that resolved to it (see ProxyResolutions). Throws, so that nothing is changed, if the
 * entry does not match.
 */
function expectElementAt(
  list: EList<unknown>,
  feature: EStructuralFeature,
  index: number | undefined,
  expected: WireValue | undefined,
  document: { objectIds: ObjectIdMap; proxies?: ProxyResolutions }
): number {
  const found = index !== undefined && Number.isInteger(index) && index >= 0 && index < list.size();
  const element = found ? list.get(index) : undefined;
  const check = expected && 'ref' in expected ? matchReference(expected.ref) : matchAttribute(expected);
  if (!found || !check.matches) {
    throw new Error(
      `Cannot change '${feature.getName()}' at index ${String(index)}: the editor expected ${check.expected} there, ` +
        `the document holds ${found ? check.found : 'no element'} (size ${list.size()}).`
    );
  }
  return index;

  function matchReference(id: string) {
    const target = document.objectIds.objectFor(id);
    return {
      matches:
        target !== undefined && (element === target || document.proxies?.targetOf(element as EObject) === target),
      expected: target ? `a ${target.eClass().getName()}` : `the unknown object '${id}'`,
      found: found ? `a ${(element as EObject).eClass().getName()}` : '',
    };
  }

  function matchAttribute(wire: { primitive: unknown } | undefined) {
    const encoded = found ? encodeAttributeValue(element, feature) : undefined;
    return {
      matches: wire !== undefined && Object.is(encoded, wire.primitive),
      expected: wire ? describePrimitive(wire.primitive) : 'no value',
      found: describePrimitive(encoded),
    };
  }
}

/** A wire-form attribute value (a string, number or boolean) as text for a message. */
function describePrimitive(value: unknown): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/**
 * Applies one already-relayed webview edit to the real object - or produces a clear
 * ApplyEditError if it can't (an unknown objectId/featureId, or a referenced value the host
 * doesn't recognize). Pure logic, no vscode dependency, same shape as handleGetObjectRequest's
 * own `{ objectIds }` narrowing and the same reasoning for it (InstanceDocument's own vscode.Uri
 * can't be constructed outside a real extension host).
 *
 * Applying the real edit here fires this object's own, real onDidChange notifications too (via
 * the generated eSet/eUnset/BasicEList machinery, unchanged) - which is what eventually marks the
 * document dirty via onDidChangeCustomDocument, separately, in InstanceEditorProvider itself.
 * `onEdit` receives the undoable record of a successful edit (see undoable-edit.ts).
 */
export function handleApplyEditRequest(
  request: ApplyEditRequest,
  document: { objectIds: ObjectIdMap; proxies?: ProxyResolutions; resource?: Resource },
  onEdit?: (edit: UndoableEdit) => void
): ApplyEditResponse | ApplyEditError {
  const fail = (message: string): ApplyEditError => ({
    type: 'typemf/applyEditError',
    requestId: request.requestId,
    message,
  });

  const obj = document.objectIds.objectFor(request.objectId);
  if (!obj) return fail(`No object known for id '${request.objectId}'.`);
  const feature = document.objectIds.objectFor(request.featureId) as EStructuralFeature | undefined;
  if (!feature) return fail(`No feature known for id '${request.featureId}'.`);
  // The webview shows such objects read-only; this keeps a change from being lost on saving.
  const readOnly = document.resource && readOnlyReason(obj, document.resource);
  if (readOnly) return fail(`Cannot change '${feature.getName()}' of this ${obj.eClass().getName()}: ${readOnly}`);

  try {
    const value = (): unknown => decode(request.value, feature, document.objectIds);
    const edit = applyAsUndoableEdit(obj, feature, `${request.eventType} ${feature.getName()}`, () => {
      switch (request.eventType) {
        case 'SET':
          if (feature.isMany() && request.position !== undefined) {
            const list = obj.eGet(feature) as EList<unknown>;
            list.set(expectElementAt(list, feature, request.position, request.oldValue, document), value());
          } else {
            obj.eSet(feature, value());
          }
          break;
        case 'UNSET':
          obj.eUnset(feature);
          break;
        case 'ADD': {
          const list = obj.eGet(feature) as EList<unknown>;
          if (request.position !== undefined) list.addAt(request.position, value());
          else list.add(value());
          break;
        }
        case 'REMOVE': {
          const list = obj.eGet(feature) as EList<unknown>;
          if (request.position !== undefined) {
            list.removeAt(expectElementAt(list, feature, request.position, request.value, document));
          } else {
            // By value: the webview names a reference into another file by its resolved target,
            // while the list still holds the proxy it was read as (see ProxyResolutions).
            const removed = value() as EObject;
            if (!list.remove(removed)) {
              const proxy = document.proxies?.proxyResolvingTo(list as EList<EObject>, removed);
              if (proxy) list.remove(proxy);
            }
          }
          break;
        }
        case 'MOVE': {
          const list = obj.eGet(feature) as EList<unknown>;
          const from = expectElementAt(list, feature, request.oldPosition, request.value, document);
          if (request.position === undefined)
            throw new Error(`Cannot move within '${feature.getName()}': no index to move to.`);
          list.move(from, request.position);
          break;
        }
      }
    });
    onEdit?.(edit);
  } catch (err) {
    return fail((err as Error).message);
  }

  return { type: 'typemf/applyEditResult', requestId: request.requestId };
}
