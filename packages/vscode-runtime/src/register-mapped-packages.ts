import { EPackageRegistryImpl, loadEPackages, ResourceSetImpl, URI } from '@typemf/core';
import type { TypeMfRuntimeApi } from './api.js';

/** A `.ecore` file of the `typemf.ecoreMappings` setting. */
export interface MappedFile {
  /** The nsURI the setting maps. */
  nsURI: string;
  /** The absolute location of the file. */
  uri: URI;
}

/**
 * Loads `files` and registers their packages in the registry of `runtime`, with their subpackages and
 * the packages of the `.ecore` files they refer to, each under its own nsURI. A package that is already
 * registered stays. Returns what went wrong, for the user, also a file whose nsURI is not the mapped one.
 */
export async function registerMappedPackages(
  files: readonly MappedFile[],
  runtime: Pick<TypeMfRuntimeApi, 'packageRegistry' | 'resourceFactoryRegistry' | 'uriConverterRegistry'>
): Promise<string[]> {
  const registry = runtime.packageRegistry;
  const warnings: string[] = [];
  const alreadyRegistered = (nsURI: string, uri: URI) =>
    warnings.push(`a package is already registered for '${nsURI}' - ignoring ${uri.toString()}`);

  const free = files.filter((file) => !registry.containsPackage(file.nsURI));
  for (const file of files) if (!free.includes(file)) alreadyRegistered(file.nsURI, file.uri);
  if (free.length === 0) return warnings;

  // A registry of their own, so that nobody sees the packages before they can be used.
  const resourceSet = new ResourceSetImpl(
    new EPackageRegistryImpl(registry),
    runtime.resourceFactoryRegistry,
    runtime.uriConverterRegistry
  );
  const { ePackages, packages, problems } = await loadEPackages(
    resourceSet,
    free.map((file) => file.uri)
  );
  for (const problem of problems) warnings.push(`${problem.uri.toString()}: ${problem.message}`);
  free.forEach((file, i) => {
    const nsURI = ePackages[i]?.getNsURI();
    if (nsURI && nsURI !== file.nsURI) {
      warnings.push(
        `${file.uri.toString()}: the package's nsURI is '${nsURI}', not '${file.nsURI}' as in the setting - '${file.nsURI}' stays missing`
      );
    }
  });
  for (const pkg of packages) {
    const nsURI = pkg.getNsURI();
    if (nsURI && !registry.containsPackage(nsURI)) registry.register(pkg);
    else if (ePackages.includes(pkg)) {
      const { uri } = free[ePackages.indexOf(pkg)]!;
      if (nsURI) alreadyRegistered(nsURI, uri);
      else warnings.push(`${uri.toString()}: the package has no nsURI`);
    }
  }
  return warnings;
}
