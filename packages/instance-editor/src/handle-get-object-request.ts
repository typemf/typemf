import { GetObjectError, GetObjectRequest, GetObjectResponse } from './host-message-protocol.js';
import { Resource } from '@typemf/core';
import { ObjectIdMap } from './object-id-map.js';
import { ProxyResolutions } from './proxy-resolutions.js';
import { readOnlyReason } from './read-only-reason.js';
import { snapshotObject } from './snapshot-object.js';

/**
 * Looks `request.id` up in `document`'s own ObjectIdMap and snapshots it, after resolving the
 * references into other files it holds (see ProxyResolutions) - or, if the id doesn't
 * resolve to a real, currently-known object, produces a clear GetObjectError instead. Pure logic,
 * deliberately no `vscode` dependency at all: the real message wiring
 * (webviewPanel.webview.onDidReceiveMessage calling this, then posting the result back via
 * webviewPanel.webview.postMessage) is InstanceEditorProvider's own, separate responsibility -
 * this function is what makes that wiring itself trivial to keep thin and untested-but-obviously-
 * correct, with the actual logic fully covered here instead.
 *
 * Takes just `{ objectIds }`, not the full InstanceDocument, deliberately: InstanceDocument's own
 * constructor needs a real vscode.Uri, which can't be constructed outside a real extension host
 * (@types/vscode is types-only, no runtime implementation at all) - narrowing to the one field
 * this actually uses keeps it genuinely unit-testable with no vscode present, while a real
 * InstanceDocument still satisfies this structurally, with no change needed at the real call site.
 */
export async function handleGetObjectRequest(
  request: GetObjectRequest,
  document: { objectIds: ObjectIdMap; proxies?: ProxyResolutions; resource?: Resource }
): Promise<GetObjectResponse | GetObjectError> {
  const requested = document.objectIds.objectFor(request.id);
  if (!requested) {
    return {
      type: 'typemf/getObjectError',
      requestId: request.requestId,
      message: `No object known for id '${request.id}'.`,
    };
  }
  // A requested proxy is replaced by its target once resolved; the references of the object sent
  // are resolved first, so the snapshot names their targets (see ProxyResolutions).
  await document.proxies?.resolveReferencesOf(requested);
  const obj = document.proxies ? document.proxies.targetOf(requested) : requested;
  if (obj !== requested) await document.proxies?.resolveReferencesOf(obj);
  const snapshot = snapshotObject(obj, document.objectIds, document.proxies);
  // An object from another file is shown, but only the document is saved (see readOnlyReason).
  const readOnly = document.resource && !snapshot.unresolved ? readOnlyReason(obj, document.resource) : undefined;
  if (readOnly) snapshot.readOnly = readOnly;
  return { type: 'typemf/getObjectResult', requestId: request.requestId, snapshot };
}
