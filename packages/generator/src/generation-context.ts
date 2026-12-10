import { EClassifier, EPackage } from '@typemf/core';
import { inSameTree, packageFolder } from './package-tree.js';
import { TypeImportEntries, TypeImportMapping } from './type-import-mapping.js';

/**
 * What the type-resolution code needs to know about the generation in
 * progress: which package is being generated (so it can tell an internal
 * type from an external one), and the import mapping. A single shared
 * instance, like the import collector, set up once per generate() call by
 * the typescript template set (see beginGeneration) - the type-text
 * functions are called from templates and have no other way to reach it.
 */
export interface GenerationContext {
  pkg: EPackage | undefined;
  typeImports: TypeImportMapping;
  /** The `generate-ecore` option: the package is Ecore itself, generating @typemf/core. */
  generateEcore: boolean;
  /** The `package-imports` option: where the generated code of another package is, by nsURI. */
  packageImports: Map<string, string>;
  /**
   * The names the generated code gives the classes of `pkg` and of other packages, as types and in
   * the Switch (see typescript-filters.ts, classifierNames), worked out on first use.
   */
  classifierNames: { types: Map<EClassifier, string>; cases: Map<EClassifier, string> } | undefined;
  /**
   * The folder of `pkg`'s files below the output directory: `''` for the package of the `.ecore`
   * file, the names of the subpackages on the way down for a subpackage (#35). Relative import
   * paths of the options and annotations are relative to the output directory.
   */
  folder: string;
}

export const generationContext: GenerationContext = {
  pkg: undefined,
  typeImports: new TypeImportMapping(),
  generateEcore: false,
  packageImports: new Map(),
  classifierNames: undefined,
  folder: '',
};

/** The generation option for generating Ecore itself (@typemf/core's metamodel). */
export const GENERATE_ECORE_OPTION = 'generate-ecore';

/** The generation option that pre-populates the mapping - see TypeImportMapping. */
export const TYPE_IMPORTS_OPTION = 'type-imports';

/**
 * The generation option that says where the generated code of each referenced package is: an
 * object from nsURI to either a path starting with "./" or "../", relative to the output directory
 * (also for a subpackage, #35), or a module name that exports the package's types and its PackageImpl.
 */
export const PACKAGE_IMPORTS_OPTION = 'package-imports';

export function beginGeneration(pkg: EPackage, options: Record<string, unknown>): void {
  generationContext.pkg = pkg;
  const entries = options[TYPE_IMPORTS_OPTION];
  const valid = typeof entries === 'object' && entries !== null && !Array.isArray(entries);
  generationContext.typeImports = new TypeImportMapping(valid ? (entries as TypeImportEntries) : {});
  generationContext.generateEcore = options[GENERATE_ECORE_OPTION] === true;
  generationContext.packageImports = new Map(
    Object.entries(objectOption(options[PACKAGE_IMPORTS_OPTION])).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''
    )
  );
  generationContext.folder = packageFolder(pkg);
  generationContext.classifierNames = undefined;
}

/** Whether a `package-imports` location is a folder (starting with "./" or "../") rather than a module. */
export function isRelativeLocation(location: string): boolean {
  return location.startsWith('./') || location.startsWith('../');
}

function objectOption(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Back to "no generation in progress": nothing is external, the mapping is empty. */
export function resetGenerationContext(): void {
  generationContext.pkg = undefined;
  generationContext.typeImports = new TypeImportMapping();
  generationContext.generateEcore = false;
  generationContext.packageImports = new Map();
  generationContext.classifierNames = undefined;
  generationContext.folder = '';
}

/**
 * The internal/external decision, made per use during generation: a type
 * is EXTERNAL when it belongs to a package other than the one being
 * generated. With no generation in progress, or a type that belongs to no
 * package, nothing can be external.
 */
export function isExternal(classifier: EClassifier): boolean {
  const owner = classifier.getEPackage();
  return generationContext.pkg !== undefined && owner !== undefined && owner !== generationContext.pkg;
}

/**
 * Whether `pkg` is generated somewhere else than the package being generated: not in its tree (#35).
 * The packages of one tree are generated together into one output directory, so the import
 * annotations' `internal-from` applies between them, while their classes are still imported as
 * those of another package (see isExternal).
 */
export function isOutsideGeneration(pkg: EPackage | undefined): boolean {
  return generationContext.pkg !== undefined && pkg !== undefined && !inSameTree(pkg, generationContext.pkg);
}
