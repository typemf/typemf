---
'@typemf/core': minor
---

The new `loadEPackage(resourceSet, uri)` reads a `.ecore` file and makes its package ready for use: objects of its classes can be created, loaded and saved at once. It also loads the `.ecore` files the package refers to, and registers all packages in the resource set's package registry. `loadEPackages(resourceSet, uris)` loads several files that refer to each other, in any order. `new EPackageRegistryImpl(delegate)` makes a registry that also finds the packages of another one, as in EMF. `assignFreshIds`, which sets the IDs of a package's classifiers, features and operations, is now exported.

A feature with an `eGenericType` now has that type's class as its `eType`, also when the class changes later, and listeners of `eType` are told of the change, as in EMF. The `eType` of a feature typed by a type parameter is the parameter's bound, otherwise `EObject` for a reference and `EJavaObject` for an attribute, as in EMF; before, it was always `EJavaObject`, and a child in such a reference could not be loaded. Only one of `eType` and `eGenericType` is saved, as in EMF; before, a saved `.ecore` file had both, and loading it lost the type arguments.
