import { EClass, EPackage, EPackageRegistryImpl, Resource } from '@typemf/core';
import { basename } from 'node:path/posix';
import * as vscode from 'vscode';
import { findTypeCompatibleObjects, findTypeCompatibleObjectsInPackage } from './find-type-compatible-objects.js';
import { InstanceDocument } from './instance-document.js';
import { loadReferencedFile } from './load-referenced-file.js';
import { resolveDocumentIdentity } from './resolve-document-identity.js';
import { resolveMissingPackages } from './resolve-missing-packages.js';

const BROWSE_ITEM = { label: '$(folder-opened) Browse for a file...' };

/**
 * "Link external..." - the cross-document counterpart to handleReferenceCandidatesRequest's own
 * "search the current document" (see its own reasoning for the shared isInstance logic this
 * mirrors). Offers every file already loaded for the document (such as the targets of its
 * references into other files) and every package registered in the document's own resourceSet
 * (Ecore itself, plus anything the typemf.ecoreMappings setting dynamically registered at
 * activation) as a source alongside browsing the filesystem for any file type a reader is
 * registered for, since both are just a different root to search with
 * the exact same isInstance walk - see findTypeCompatibleObjectsInPackage. Lets either picker's
 * own cancel stand for "no candidates" too (returned as `{ candidateIds: [], cancelled: true }`),
 * rather than an error - dismissing a picker is a completely ordinary, expected outcome, not a
 * failure.
 *
 * A file, once picked, is loaded into document's own resourceSet (not a fresh, separate one)
 * deliberately: this reuses the SAME, already-resolved documentRegistry the current document
 * itself uses, so a reference into another instance of the same (or an already-loaded) metamodel
 * matches classifiers correctly without asking the user to resolve it a second time;
 * missing-package resolution (resolveMissingPackages, the same picker openExistingInstance's own
 * flow already uses) only runs for whatever the picked file needs that neither the document nor
 * the runtime's shared registry has (see loadReferencedFile). The loaded resource, and everything in it, then stays alive for as long as anything in the
 * current document's own object graph actually references it - ordinary JS reachability, no extra
 * bookkeeping needed (see EObject.eResource() for how a reference's own cross-document save path
 * depends on this later).
 */
export async function browseExternalReferenceCandidates(
  document: Pick<InstanceDocument, 'resourceSet' | 'resource' | 'objectIds' | 'sharedPackages'>,
  declaredType: EClass
): Promise<{ candidateIds: string[]; cancelled: boolean }> {
  const registeredPackages = document.resourceSet.getPackageRegistry().getAllPackages();
  const packageItems: SourceItem[] = registeredPackages.map((pkg) => ({
    label: pkg.getName() ?? pkg.getNsURI() ?? '(unnamed package)',
    description: pkg.getNsURI(),
    pkg,
  }));
  // Files loaded for the document, e.g. the targets of its references into other files.
  const fileItems: SourceItem[] = document.resourceSet
    .getResources()
    .filter((resource) => resource !== document.resource && resource.isLoaded())
    .map((resource) => ({
      label: basename(resource.getURI().getPath()),
      description: resource.getURI().deresolve(document.resource.getURI()).toString(),
      resource,
    }));
  const sources = [...fileItems, ...packageItems];

  const sourcePick =
    sources.length > 0
      ? await vscode.window.showQuickPick([...sources, BROWSE_ITEM], {
          title: 'Link external... - choose a model to search',
        })
      : BROWSE_ITEM;
  if (!sourcePick) return { candidateIds: [], cancelled: true };

  if (sourcePick !== BROWSE_ITEM) {
    const source = sourcePick as SourceItem;
    const candidateIds = source.pkg
      ? findTypeCompatibleObjectsInPackage(source.pkg, declaredType, document.objectIds)
      : findTypeCompatibleObjects(source.resource!, declaredType, document.objectIds);
    return { candidateIds, cancelled: false };
  }

  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    filters: {
      'Model files': document.resourceSet.getResourceFactoryRegistry().getFileExtensions(),
      'All files': ['*'],
    },
  });
  const fileUri = picked?.[0];
  if (!fileUri) return { candidateIds: [], cancelled: true };

  const externalUri = resolveDocumentIdentity(fileUri.scheme, fileUri.fsPath, fileUri.toString());
  const known = new EPackageRegistryImpl(document.sharedPackages);
  for (const pkg of registeredPackages) known.register(pkg);
  const resource = await loadReferencedFile(document.resourceSet, externalUri, document.sharedPackages, (missing) =>
    resolveMissingPackages(missing, known)
  );
  if (!resource) return { candidateIds: [], cancelled: true };

  const candidateIds = findTypeCompatibleObjects(resource, declaredType, document.objectIds);
  return { candidateIds, cancelled: false };
}

interface SourceItem extends vscode.QuickPickItem {
  pkg?: EPackage;
  resource?: Resource;
}
