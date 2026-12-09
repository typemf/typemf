import { EPackage, EPackageRegistry, Resource, ResourceSet, URI } from '@typemf/core';
import { registerIfNew } from './register-if-new.js';

/**
 * Asks for the packages no registry provides, as resolveMissingPackages does: their packages by
 * nsURI, or undefined if the user cancelled.
 */
export type ResolveMissingPackages = (missing: string[]) => Promise<Map<string, EPackage> | undefined>;

/**
 * Loads the file at `uri` into a document's resource set (for a reference into it, or to link
 * one of its objects), or returns the resource if it is already loaded. The packages the file
 * declares are registered for the document first: from `shared` (the runtime's registry, with
 * every package that extensions provide) where it has them, otherwise through `resolveMissing`.
 * Without `resolveMissing` the file is loaded anyway, and fails if it needs a missing package.
 *
 * A reader that cannot list a file's packages (its peekReferencedNsURIs throws) does not stop the
 * load. Throws if there is no reader for the file or it cannot be loaded; the resource is then
 * removed from the set again. Returns undefined if the user cancelled resolving packages.
 */
export async function loadReferencedFile(
  resourceSet: ResourceSet,
  uri: URI,
  shared: EPackageRegistry | undefined,
  resolveMissing?: ResolveMissingPackages
): Promise<Resource | undefined> {
  const fileURI = uri.trimFragment();
  const existing = await resourceSet.getResource(fileURI, false);
  if (existing?.isLoaded()) return existing;
  const resource = existing ?? resourceSet.createResource(fileURI);
  try {
    const missing = await registerDeclaredPackages(resourceSet, resource, shared);
    if (missing.length > 0 && resolveMissing) {
      const resolved = await resolveMissing(missing);
      if (!resolved) {
        if (!existing) resourceSet.removeResource(resource);
        return undefined;
      }
      for (const pkg of resolved.values()) registerIfNew(resourceSet.getPackageRegistry(), pkg);
    }
    await resource.load();
    return resource;
  } catch (err) {
    if (!existing) resourceSet.removeResource(resource);
    throw err;
  }
}

/** Registers the packages `resource`'s file declares from `shared`; returns the nsURIs of the
 *  ones neither registry has. */
async function registerDeclaredPackages(
  resourceSet: ResourceSet,
  resource: Resource,
  shared: EPackageRegistry | undefined
): Promise<string[]> {
  const converter = resourceSet.getUriConverterRegistry().getConverter(resource.getURI());
  if (!converter) return []; // load() reports the missing converter
  let declared: string[];
  try {
    declared = await resource.getSerializer().peekReferencedNsURIs(await converter.readBinary(resource.getURI()));
  } catch {
    return []; // not every reader can list them; load() reports a missing one, or an unreadable file
  }
  const registry = resourceSet.getPackageRegistry();
  const missing: string[] = [];
  for (const nsURI of declared) {
    if (registry.getPackage(nsURI)) continue;
    const pkg = shared?.getPackage(nsURI);
    if (pkg) registry.register(pkg);
    else missing.push(nsURI);
  }
  return missing;
}
