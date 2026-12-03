import { EObject, isEPackage, Resource } from '@typemf/core';

/**
 * Why the editor of `document` must not change `obj`, or undefined if `obj` is part of the
 * document. Only the document is ever saved (see ProxyResolutions), so a change to an object from
 * another file - a referenced file, or a registered package - would be lost, or would change a
 * metamodel every document shares.
 */
export function readOnlyReason(obj: EObject, document: Resource): string | undefined {
  const resource = obj.eResource();
  if (resource === document) return undefined;
  if (resource) {
    return `It belongs to '${resource.getURI().deresolve(document.getURI()).toString()}', which this editor does not save.`;
  }
  let root = obj;
  while (root.eContainer()) root = root.eContainer()!;
  if (isEPackage(root) && root.getNsURI()) return `It belongs to the registered package '${root.getNsURI()}'.`;
  return 'It is not part of this document.';
}
