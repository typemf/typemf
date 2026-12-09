import { URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { EcoreMappingEntry, resolveMappings } from './ecore-mappings.js';
import { registerMappedPackages } from './register-mapped-packages.js';
import type { TypeMfRuntimeApi } from './api.js';

/**
 * Reads the `typemf.ecoreMappings` setting (merged across scopes, see resolveMappings) and registers
 * the packages of its .ecore files in `runtime.packageRegistry` (see registerMappedPackages).
 *
 * A real `vscode` value import, unlike typemf-runtime.ts/register-defaults.ts/ecore-mappings.ts -
 * this genuinely needs vscode.workspace.getConfiguration() and real filesystem access, so it's
 * kept in its own file rather than folded into those, the same reasoning extension.ts's own
 * `import type` split was built around.
 */
export async function loadConfiguredEcoreMappings(
  workspaceFolders: readonly vscode.WorkspaceFolder[],
  runtime: TypeMfRuntimeApi
): Promise<void> {
  const firstFolder = workspaceFolders[0];

  // getConfiguration's second argument is what makes workspaceFolderValue resolve to the RIGHT
  // folder's own settings in a multi-root workspace - and "always resolve relative paths against
  // the first workspace folder" (decided earlier) means that's also the one folder whose
  // workspaceFolderValue is relevant here, not any other folder's.
  const inspected = vscode.workspace
    .getConfiguration('typemf', firstFolder?.uri)
    .inspect<EcoreMappingEntry[]>('ecoreMappings');
  const mappings = resolveMappings(inspected ?? {});
  if (mappings.length === 0) return;

  if (!firstFolder) {
    console.warn(
      `typemf.ecoreMappings: ${mappings.length} entr${mappings.length === 1 ? 'y' : 'ies'} configured, but no workspace folder is open to resolve relative paths against - skipping.`
    );
    return;
  }

  // A file:// converter is needed to actually read .ecore files from disk - normally already
  // registered by activateRuntime (the workspace file system one); this is the fallback when
  // nothing handles file:// yet. The extension host (unlike a webview) is always Node-capable, so
  // registering it into the SHARED uriConverterRegistry - not a separate, throwaway one just for
  // this loading step - is safe, and lets every other extension sharing this runtime benefit from
  // file:// support too, not just this one loading pass.
  if (!runtime.uriConverterRegistry.getConverter(URI.createFileURI('/'))) {
    runtime.uriConverterRegistry.register(new NodeFileUriConverter());
  }

  const files = mappings.map(({ nsURI, ecoreFile }) => ({
    nsURI,
    uri: URI.createFileURI(join(firstFolder.uri.fsPath, ecoreFile)),
  }));
  try {
    for (const warning of await registerMappedPackages(files, runtime)) {
      console.warn(`typemf.ecoreMappings: ${warning}`);
    }
  } catch (err) {
    console.warn(`typemf.ecoreMappings: failed to load the metamodels: ${(err as Error).message}`);
  }
}
