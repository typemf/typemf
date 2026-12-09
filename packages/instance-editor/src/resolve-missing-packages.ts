import { EPackage, EPackageRegistry } from '@typemf/core';
import * as vscode from 'vscode';
import { addPickedFiles, noPicks } from './load-local-ecore-package.js';

/**
 * A persistent picker (not a sequence of separate dialogs) that stays open until every missing
 * nsURI is resolved - only then does "Load" become reachable at all, since the item list stays
 * empty (and so has nothing for Enter/onDidAccept to confirm) until `remaining` is empty. `Esc`
 * (the standard way to dismiss any VS Code QuickPick) is Cancel; no separate Cancel button.
 *
 * All files picked so far are loaded together, so that they can refer to each other. A problem with
 * them, or a pick that provides nothing missing, gets a transient warning, not a blocking error: the
 * picker keeps running exactly as it was.
 *
 * Returns the packages the files provide that `known` does not have, by nsURI, once every missing one is
 * among them, or undefined if the user cancelled before that happened.
 */
export async function resolveMissingPackages(
  missing: readonly string[],
  known: EPackageRegistry | undefined
): Promise<Map<string, EPackage> | undefined> {
  let picks = noPicks<vscode.Uri>(missing);

  return new Promise((resolvePromise) => {
    const qp = vscode.window.createQuickPick();
    qp.ignoreFocusOut = true;
    const browseButton: vscode.QuickInputButton = {
      iconPath: new vscode.ThemeIcon('folder-opened'),
      tooltip: 'Select .ecore file(s)...',
    };
    qp.buttons = [browseButton];

    let settled = false;
    const refresh = (): void => {
      qp.title =
        picks.remaining.length === 0
          ? 'All required metamodels resolved - press Enter to load'
          : `Missing metamodels (${picks.remaining.length}): ${picks.remaining.join(', ')}`;
      qp.items = picks.remaining.length === 0 ? [{ label: '$(check) Load' }] : [];
    };
    refresh();

    qp.onDidTriggerButton(() => {
      void (async () => {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: true,
          filters: { 'Ecore Models': ['ecore'] },
        });
        if (!picked || picked.length === 0) return;

        qp.busy = true;
        try {
          const result = await addPickedFiles(missing, picks, picked, known);
          for (const warning of result.warnings) void vscode.window.showWarningMessage(warning);
          picks = result.picks;
        } catch (err) {
          void vscode.window.showWarningMessage(`Failed to load the metamodels: ${(err as Error).message}`);
        }
        qp.busy = false;
        refresh();
      })();
    });

    qp.onDidAccept(() => {
      if (picks.remaining.length === 0) {
        settled = true;
        qp.hide();
        resolvePromise(picks.resolved);
      }
    });

    qp.onDidHide(() => {
      qp.dispose();
      if (!settled) resolvePromise(undefined);
    });

    qp.show();
  });
}
