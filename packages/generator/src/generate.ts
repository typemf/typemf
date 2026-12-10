import { assignFreshIds, EPackage } from '@typemf/core';
import nunjucks from 'nunjucks';
import { FileExtension } from './file-extension.js';
import { GeneratedFile } from './generated-file.js';
import { findSubpackageProblems, packageFolder, packageLabel, packageTree } from './package-tree.js';
import { TemplateSet } from './template-set.js';

/**
 * Renders `templateSet`'s main.njk once for `pkg` and once for each of its subpackages, recursively,
 * whose files go to a folder named after the subpackage (see packageFolder). Pure - no
 * disk I/O beyond reading the template files themselves; writing the
 * returned files anywhere is a separate, later step the caller owns. See
 * the design discussion for why `outputDir` deliberately isn't a
 * parameter here: every returned path is relative, so relative imports
 * between generated files are computable without knowing an eventual
 * absolute location.
 */
export function generate(
  pkg: EPackage,
  templateSet: TemplateSet,
  options: Record<string, unknown> = {}
): GeneratedFile[] {
  // The package and its subpackages, each into a folder of its own (#35). Everything is checked
  // before anything is rendered.
  const packages = packageTree(pkg);
  const problems = findSubpackageProblems(pkg);
  for (const each of packages) {
    assignFreshIds(each);
    const label = each === pkg ? '' : `${packageLabel(each)}: `;
    problems.push(...(templateSet.validate?.(each, options) ?? []).map((p) => label + p));
  }
  if (problems.length > 0) {
    throw new Error(
      `Cannot generate from this package - ${templateSet.name} found ${problems.length} unresolved problem(s):\n` +
        problems.map((p) => `  - ${p}`).join('\n')
    );
  }

  const files = packages.flatMap((each) => {
    const folder = packageFolder(each);
    return render(each, templateSet, options).map((file) => ({
      path: folder === '' ? file.path : `${folder}/${file.path}`,
      content: file.content,
    }));
  });
  // Compared without case: `Types/…` and `types/…` are one file on macOS and Windows.
  const paths = new Set<string>();
  for (const file of files) {
    const key = file.path.toLowerCase();
    if (paths.has(key))
      throw new Error(`Cannot generate from this package: two generated files would be '${file.path}'.`);
    paths.add(key);
  }
  return files;
}

/** Renders `templateSet`'s main.njk once, over `pkg` alone; the paths are relative to its folder. */
function render(pkg: EPackage, templateSet: TemplateSet, options: Record<string, unknown>): GeneratedFile[] {
  const loader = new nunjucks.FileSystemLoader(templateSet.baseFolder, { noCache: true });
  const env = new nunjucks.Environment(loader, { autoescape: false, trimBlocks: true, lstripBlocks: true });

  const fileExtension = new FileExtension(
    templateSet.postProcessFile ? (path, content) => templateSet.postProcessFile!(path, content, options) : undefined
  );
  env.addExtension('file', fileExtension);
  env.addGlobal('package', pkg);
  env.addGlobal('options', options);

  templateSet.configureEnvironment?.(env, { pkg, options });

  env.render('main.njk');

  return fileExtension.getCollected();
}
