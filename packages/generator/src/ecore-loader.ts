import { EPackage, loadEPackage, ResourceSetImpl, URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';

/**
 * Loads the package of the `.ecore` file at `ecoreFilePath`, with the files it refers to, ready for
 * `generate()`. An explicit supertype `EObject` of Ecore stays, as in EMF.
 *
 * @throws Error if there is a problem with one of the files.
 */
export async function loadEcorePackage(ecoreFilePath: string): Promise<EPackage> {
  const resourceSet = new ResourceSetImpl();
  resourceSet.getUriConverterRegistry().register(new NodeFileUriConverter());
  registerXmiFormat(resourceSet.getResourceFactoryRegistry());

  const { ePackage, problems } = await loadEPackage(resourceSet, URI.createFileURI(ecoreFilePath));
  if (problems.length > 0 || !ePackage) {
    throw new Error(
      `Cannot load '${ecoreFilePath}':\n` + problems.map((p) => `  - ${p.uri.toString()}: ${p.message}`).join('\n')
    );
  }
  return ePackage;
}
