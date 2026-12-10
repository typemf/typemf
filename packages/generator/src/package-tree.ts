import { EPackage } from '@typemf/core';

/** The top package of the tree `pkg` belongs to: `pkg` itself unless it is a subpackage. */
export function rootPackageOf(pkg: EPackage): EPackage {
  let root = pkg;
  for (let parent = root.getESuperPackage(); parent; parent = parent.getESuperPackage()) root = parent;
  return root;
}

/**
 * The folder the files of `pkg` are generated into, relative to those of its root package: the
 * names of the subpackages on the way down, joined by `/`, and `''` for the root itself.
 */
export function packageFolder(pkg: EPackage): string {
  const names: string[] = [];
  for (let p: EPackage | undefined = pkg; p?.getESuperPackage(); p = p.getESuperPackage())
    names.unshift(p.getName() ?? '');
  return names.join('/');
}

/** `root` and its subpackages, recursively, parents before their subpackages. */
export function packageTree(root: EPackage): EPackage[] {
  return [root, ...root.getESubpackages().toArray().flatMap(packageTree)];
}

/** Whether `a` and `b` belong to the same package tree, as the packages of one `.ecore` file. */
export function inSameTree(a: EPackage, b: EPackage): boolean {
  return rootPackageOf(a) === rootPackageOf(b);
}

/**
 * Messages for the subpackages of `root` that cannot be generated, as EMF's `EcoreValidator`: one
 * without nsURI or nsPrefix, two of one parent with the same name (their folders would be the same),
 * and the same nsURI twice in the tree.
 */
export function findSubpackageProblems(root: EPackage): string[] {
  const messages: string[] = [];
  const byNsURI = new Map<string, EPackage>();
  for (const pkg of packageTree(root)) {
    const label = packageLabel(pkg);
    if (pkg !== root) {
      if (!pkg.getNsURI()) messages.push(`${label}: a subpackage needs an nsURI`);
      if (pkg.getNsPrefix() === undefined) messages.push(`${label}: a subpackage needs an nsPrefix`);
    }
    const nsURI = pkg.getNsURI();
    if (nsURI) {
      const other = byNsURI.get(nsURI);
      if (other) messages.push(`${label}: the nsURI '${nsURI}' is also the nsURI of ${packageLabel(other)}`);
      else byNsURI.set(nsURI, pkg);
    }
    const seen = new Set<string>();
    for (const sub of pkg.getESubpackages()) {
      const name = sub.getName() ?? '';
      if (seen.has(name)) messages.push(`${label}: two subpackages are named '${name}'`);
      seen.add(name);
    }
  }
  return messages;
}

/** The package's name with those of its super packages, as `outer/memory`. */
export function packageLabel(pkg: EPackage): string {
  const names: string[] = [];
  for (let p: EPackage | undefined = pkg; p; p = p.getESuperPackage()) names.unshift(p.getName() ?? '');
  return names.join('/');
}
