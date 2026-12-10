import { EFactoryImpl, EObject, EPackageRegistry, isEPackage } from '@typemf/core';

/**
 * Gives the root of a loaded `.ecore` document a factory of its own when its nsURI is in the
 * document's registry, which holds the namespaces the file declares: in practice only for
 * `Ecore.ecore` itself, whose nsURI is that of its `ecore:` prefix (#127).
 *
 * The webview's eagerness rule (`needsEagerOwnFeatures` in snapshot-serializer.ts) treats an
 * EClass whose package has no factory, or a `DynamicEFactoryImpl`, as dynamic and resolves its
 * features eagerly. Without a factory on the root, every classifier of `Ecore.ecore` looked
 * dynamic, which caused a storm of sequential round trips when opening the file. A `.ecore`
 * document holds instances of Ecore's classes, never of its own, so its classifiers need no such
 * resolving.
 *
 * The root gets a new `EFactoryImpl`, as a package read from a file has in EMF, and never the
 * registered package's factory: `eFactoryInstance` and `EFactory.ePackage` are opposites, so that
 * would take the factory off the registered package, and nothing of that package could be
 * created any more.
 */
export function setFactoryOfLoadedRoot(root: EObject | undefined, registry: EPackageRegistry): void {
  if (!isEPackage(root) || root.getEFactoryInstance()) return;
  const nsURI = root.getNsURI();
  const known = nsURI ? registry.getPackage(nsURI) : undefined;
  if (known && known !== root) root.setEFactoryInstance(new EFactoryImpl());
}
