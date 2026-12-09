import {
  EPackage,
  EPackageProblem,
  EPackageRegistry,
  EPackageRegistryImpl,
  LoadedEPackage,
  LoadedEPackages,
  loadEPackages,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';

/** A file the user picked; a `vscode.Uri` is one. */
export interface LocalFile {
  fsPath: string;
}

/**
 * Loads the packages of `.ecore` files, with those they refer to. They can refer to each other and to
 * the packages of `known` by nsURI; nothing is registered there.
 */
export function loadLocalEcorePackages(
  files: readonly LocalFile[],
  known?: EPackageRegistry
): Promise<LoadedEPackages> {
  const resourceSet = new ResourceSetImpl(new EPackageRegistryImpl(known));
  registerXmiFormat(resourceSet.getResourceFactoryRegistry());
  resourceSet.getUriConverterRegistry().register(new NodeFileUriConverter());
  return loadEPackages(
    resourceSet,
    files.map((file) => URI.createFileURI(file.fsPath))
  );
}

/** Loads the package of one `.ecore` file as {@link loadLocalEcorePackages} does; throws if it has none. */
export async function loadLocalEcorePackage(
  file: LocalFile,
  known?: EPackageRegistry
): Promise<LoadedEPackage & { ePackage: EPackage }> {
  const { ePackages, packages, problems } = await loadLocalEcorePackages([file], known);
  const ePackage = ePackages[0];
  if (!ePackage) {
    throw new Error(`'${file.fsPath}' has no EPackage. ${problems.map(describeProblem).join(' ')}`);
  }
  return { ePackage, packages, problems };
}

/** What {@link loadMissingPackages} found for the missing nsURIs. */
export interface MissingPackages extends LoadedEPackages {
  /** The packages the files provide that `known` does not have, by nsURI. */
  resolved: Map<string, EPackage>;
  /** The nsURIs that are still missing. */
  remaining: string[];
}

/** Loads the packages of `files`, which the user picked for the nsURIs `missing`. */
export async function loadMissingPackages(
  missing: readonly string[],
  files: readonly LocalFile[],
  known?: EPackageRegistry
): Promise<MissingPackages> {
  const loaded = await loadLocalEcorePackages(files, known);
  const resolved = new Map<string, EPackage>();
  for (const pkg of loaded.packages) {
    const nsURI = pkg.getNsURI();
    if (nsURI && !resolved.has(nsURI) && !known?.containsPackage(nsURI)) resolved.set(nsURI, pkg);
  }
  return { ...loaded, resolved, remaining: missing.filter((nsURI) => !resolved.has(nsURI)) };
}

/** A problem with a `.ecore` file, as the user is shown it: the file, then the message. */
export function describeProblem(problem: EPackageProblem): string {
  return `${problem.uri.toString()}: ${problem.message}`;
}

/** What the user has picked so far for missing metamodels; see {@link addPickedFiles}. */
export interface MissingPackagesPicks<F extends LocalFile = LocalFile> {
  /** The files picked so far that have a package. */
  files: F[];
  /** The packages the files provide that `known` does not have, by nsURI. */
  resolved: Map<string, EPackage>;
  /** The nsURIs that are still missing. */
  remaining: string[];
  /** The problems the user has been shown. */
  shownProblems: Set<string>;
}

/** No picks yet for the nsURIs `missing`. */
export function noPicks<F extends LocalFile>(missing: readonly string[]): MissingPackagesPicks<F> {
  return { files: [], resolved: new Map(), remaining: [...missing], shownProblems: new Set() };
}

/**
 * Loads the files the user has `picked` for the nsURIs `missing` together with those picked before, so
 * that they can refer to each other. Returns the new picks, without the files that have no package, and
 * the warnings for the user: problems not shown before, and a pick that provides nothing missing.
 */
export async function addPickedFiles<F extends LocalFile>(
  missing: readonly string[],
  picks: MissingPackagesPicks<F>,
  picked: readonly F[],
  known?: EPackageRegistry
): Promise<{ picks: MissingPackagesPicks<F>; warnings: string[] }> {
  const candidates = [...picks.files, ...picked];
  const loaded = await loadMissingPackages(missing, candidates, known);
  const shownProblems = new Set(picks.shownProblems);
  const warnings: string[] = [];
  for (const problem of loaded.problems.map(describeProblem)) {
    if (!shownProblems.has(problem)) warnings.push(problem);
    shownProblems.add(problem);
  }
  if (loaded.remaining.length === picks.remaining.length) {
    warnings.push(`None of the missing metamodels is in ${picked.map((file) => `'${file.fsPath}'`).join(', ')}.`);
  }
  const files = candidates.filter((_, i) => loaded.ePackages[i] !== undefined);
  return { picks: { files, resolved: loaded.resolved, remaining: loaded.remaining, shownProblems }, warnings };
}
