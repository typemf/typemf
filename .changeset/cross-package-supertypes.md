---
'@typemf/generator': minor
---

A class can now extend a class of another `.ecore` file, as its first or a later supertype, also when the files refer to each other; before, the generation stopped with "the supertype … belongs to another package, which is not supported yet". The supertype is imported through `package-imports` as a reference type is: the interface extends its interface, the `Impl` extends its `Impl` (`ProgramImpl extends ModuleImpl`), and a later supertype is mixed in as within one package. The Switch has a case for it, as EMF's. Every package among the supertypes, also indirect ones, needs a `package-imports` entry, and so do the packages of the types of mixed-in features; `summarizeModel()` lists them in `referencedPackages`. A module named in `package-imports` now has to export the package's `Impl` classes too. The body of an operation or feature mixed in from another package imports from the `from` of its import annotation, not its `internal-from`.

Classes of Ecore can be supertypes as well, such as `ENamedElement`, whose `Impl` comes from `@typemf/core`. Ecore's `EObject` as an explicit supertype is now kept in the generated package, as in EMF, instead of being left out; its 15 operations then count in the class's `getEAllOperations()`, so the class's own operation IDs in `Ids` start at 15, as in EMF.

A generated package whose classes extend classes of another package checks, when it is built, that they still have the features it was generated with, and throws "LangPackage was generated against another version of BasePackage: …" otherwise; generate it again then. When the files refer to each other, the check waits until the other package is built, and if it fails both packages are dropped again, so that every use of either throws. A package generated with an earlier version of the generator is not checked against, so generate the packages of a cycle together.

A class of another package whose name a class of the package has, as a supertype or a reference type, is now named `<Package>_<Name>` in the generated code (`Module as Base_Module`, `caseBase_Module`), or `<Name>_1`, `<Name>_2`, … when that is taken too, as EMF names its Switch methods; before, the generation failed with an import collision. The exported filter `findOtherPackageSuperTypes` is removed.

An attribute typed Ecore's `EJavaClass` now compiles: its type is `TypeScriptClass<unknown>`, where the generated code had a bare `TypeScriptClass`.
