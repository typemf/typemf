# @typemf/generator

## 0.13.0

### Minor Changes

- [#129](https://github.com/typemf/typemf/pull/129) [`4d98685`](https://github.com/typemf/typemf/commit/4d986852b0c47e71bc3c73b4a2e2fc2137e22e5d) Thanks [@bergerbd](https://github.com/bergerbd)! - A class can now extend a class of another `.ecore` file, as its first or a later supertype, also when the files refer to each other; before, the generation stopped with "the supertype … belongs to another package, which is not supported yet". The supertype is imported through `package-imports` as a reference type is: the interface extends its interface, the `Impl` extends its `Impl` (`ProgramImpl extends ModuleImpl`), and a later supertype is mixed in as within one package. The Switch has a case for it, as EMF's. Every package among the supertypes, also indirect ones, needs a `package-imports` entry, and so do the packages of the types of mixed-in features; `summarizeModel()` lists them in `referencedPackages`. A module named in `package-imports` now has to export the package's `Impl` classes too. The body of an operation or feature mixed in from another package imports from the `from` of its import annotation, not its `internal-from`.

  Classes of Ecore can be supertypes as well, such as `ENamedElement`, whose `Impl` comes from `@typemf/core`. Ecore's `EObject` as an explicit supertype is now kept in the generated package, as in EMF, instead of being left out; its 15 operations then count in the class's `getEAllOperations()`, so the class's own operation IDs in `Ids` start at 15, as in EMF.

  A generated package whose classes extend classes of another package checks, when it is built, that they still have the features it was generated with, and throws "LangPackage was generated against another version of BasePackage: …" otherwise; generate it again then. When the files refer to each other, the check waits until the other package is built, and if it fails both packages are dropped again, so that every use of either throws. A package generated with an earlier version of the generator is not checked against, so generate the packages of a cycle together.

  A class of another package whose name a class of the package has, as a supertype or a reference type, is now named `<Package>_<Name>` in the generated code (`Module as Base_Module`, `caseBase_Module`), or `<Name>_1`, `<Name>_2`, … when that is taken too, as EMF names its Switch methods; before, the generation failed with an import collision. The exported filter `findOtherPackageSuperTypes` is removed.

  An attribute typed Ecore's `EJavaClass` now compiles: its type is `TypeScriptClass<unknown>`, where the generated code had a bare `TypeScriptClass`.

- [#125](https://github.com/typemf/typemf/pull/125) [`9d973f7`](https://github.com/typemf/typemf/commit/9d973f763edf7740daabfa27ad82c787f456a55f) Thanks [@bergerbd](https://github.com/bergerbd)! - `.ecore` files that refer to each other can be generated, each with its own config and a `package-imports` entry for the other; before, the generation stopped. The generated packages can be used in either order. A reference's `eOpposite` and `eKeys` in another package are now kept in the generated package instead of being left out; generate the code again to get them.

- [#132](https://github.com/typemf/typemf/pull/132) [`895a021`](https://github.com/typemf/typemf/commit/895a021b1baa560a9375b8b05d3d838d4f7c0974) Thanks [@bergerbd](https://github.com/bergerbd)! - Subpackages are generated; before, only the package of the `.ecore` file was. Each subpackage of the `.ecore` file becomes a package of its own, with its own package class, factory, Switch and type guards, in a folder named after it (`memory/MemoryPackage.ts`, `memory/types/Record.ts`, …). The packages of one file import each other without `package-imports` entries, and the parent's package class adds its subpackages, so `getESubpackages()` and `getESuperPackage()` are as in the file whichever package is used first. A package without classifiers still gets a package class, so the tree stays as in the file. Register each package by its own nsURI. The generation stops with a message when a subpackage has no nsURI or nsPrefix, when two subpackages of one parent have the same name, when two packages of the file have the same nsURI, when two package classes would have the same name, or when two generated files would have the same path. An import annotation's `internal-from` applies between the packages of one file, relative to `outputDir` as everywhere. For template set authors: `main.njk`, `validate` and `configureEnvironment` now run once per package, and the paths of a subpackage's files are put below its folder.

- [#122](https://github.com/typemf/typemf/pull/122) [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c) Thanks [@bergerbd](https://github.com/bergerbd)! - Attributes of generated classes start with their default value, as in EMF. Before, only those of primitive types did: an unset `EString`, enum, `EDoubleObject`, `EDate` or other attribute read as `undefined`, also with a `defaultValueLiteral`. Now its getter and `eGet` return the `defaultValueLiteral`, or for an enum without one the first literal, and `eUnset` restores it. An attribute that holds its default counts as unset, so XMI and JSON don't save it, unless it is `unsettable` and not of a primitive type. An ID attribute that holds its default gives the object no ID; a reference by that ID in an existing file no longer resolves, as in EMF. The getter of an enum no longer includes `undefined` (`getStatus(): Status`), and `setStatus(undefined)` stores the default; code of yours that overrides such a getter with `Status | undefined`, or an operation body that stores `undefined` in the attribute's field, no longer compiles. An attribute computed by a `get` body counts as unset while the body returns the default. A default that is not a value of the attribute's type stops the generation: `abc` for an `EDoubleObject`, and now also `1.5` or an empty text for an `EInt`; `NaN` and `INF` work for an `EDouble`. Regenerate your code to get the defaults.

- [#124](https://github.com/typemf/typemf/pull/124) [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd) Thanks [@bergerbd](https://github.com/bergerbd)! - The generator reads `.ecore` files with `loadEPackage` of `@typemf/core` and no longer drops what it doesn't know: the exceptions of operations are kept, a generic supertype counts as a supertype, and a feature typed by a type parameter gets the type of the parameter's bound, or `EObject` for a reference. Any problem with a file now stops the generation, such as a reference to a class that does not exist, which was ignored before. A class named `EObject`, which was left out without a message, stops it too. The new key `isSet` of the annotation `https://typemf.dev/generator/feature` gives the body of a feature's `eIsSet`. A reference with a `get` body that uses its own field can now be set by its opposite. Removed: `buildEcoreMetaSchema` and `convertDynamicEcoreToTyped`.

- [#113](https://github.com/typemf/typemf/pull/113) [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6) Thanks [@bergerbd](https://github.com/bergerbd)! - A data type without a `type` in its `https://typemf.dev/generator` annotation gets the TypeScript type of Ecore's data type with the same `instanceClassName`: `int` is `number`, `java.lang.Integer` `number | undefined`, `java.util.Date` `Date`, and `org.eclipse.emf.ecore.resource.Resource` is `Resource`, imported from `@typemf/core`. Before, the generator wrote the class name (`int`), which does not compile. A data type of the class `org.eclipse.emf.common.util.EList`, `java.lang.Class` or `java.util.Map` still gives code that does not compile (`EList` and `TypeScriptClass` need a type argument, `EMap` is not exported by `@typemf/core`); give it a `type`. Without `instanceClassName`, the class EMF derives from `instanceTypeName` counts (`int`, or `java.util.List` for `java.util.List<E>`). A feature of a data type with a primitive Java class (`int`, `boolean`, `long`, `char`, …) is a field that starts at its zero or its `defaultValueLiteral`, as in EMF's generated code, and `EChar` now counts as such a type (`'\u0000'`). A single-valued attribute of a data type of your own with `instanceClassName="boolean"` gets an `is` getter, as `EBoolean` and as in EMF: regenerating renames its getter from `getFlag()` to `isFlag()`; one of `java.lang.Boolean` keeps `getFlag()`. Generated packages set each classifier's `instanceClassName` and `instanceTypeName` where the model declares them, which `@typemf/core` uses for defaults and the conversion to and from text. A wrapper type's `number | undefined` is no longer written as `number | undefined | undefined`.

- [#115](https://github.com/typemf/typemf/pull/115) [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9) Thanks [@bergerbd](https://github.com/bergerbd)! - `unique="false"` and `ordered="false"` of features, operations and parameters, `serializable="false"` of data types and enums and the `eKeys` of references in a `.ecore` file now reach the package that `loadEcorePackage` returns and the generated package. The generated package also has `interface="true"` of classes, the lower and upper bound of each operation and `resolveProxies="false"` of references. Before, all of these read as their defaults in the generated package. After the code is generated again, the list of an attribute with `unique="false"` accepts duplicates, as in EMF. A class with `interface="true"` is abstract in the generated package and the factory has no `create` method for it, as in EMF. A generated enum keeps `serializable="false"`, which EMF's generated code drops. The new detail `required="true"` of the `https://typemf.dev/generator` annotation on an operation leaves `undefined` out of its return type, whatever its lower bound.

- [#121](https://github.com/typemf/typemf/pull/121) [`1d196f7`](https://github.com/typemf/typemf/commit/1d196f7b1ebb34ca41adaec8108576aceb9572bc) Thanks [@bergerbd](https://github.com/bergerbd)! - A class can redefine an inherited operation, a feature's getter or setter can implement one (the feature `definition` an operation `getDefinition()`), and several supertypes can have the same operation. Before, each of these stopped the generation as a name collision. A redefinition without a body inherits the body, and of several supertypes the last body counts. Operations without a type now return `void` instead of `EObject | undefined`, and those with several values `EList<Item>` instead of `Item | undefined`, as in EMF; a body that returns something else no longer compiles. An overloaded operation without a type no longer throws after its body ran. An unchangeable feature `name` no longer collides with an operation `setName()`. Cases that still stop the generation are in the README.

- [#116](https://github.com/typemf/typemf/pull/116) [`d59e0b8`](https://github.com/typemf/typemf/commit/d59e0b8d87621154b56913170e8b4926f4a4712e) Thanks [@bergerbd](https://github.com/bergerbd)! - A class with several supertypes inherits from all of them, as in EMF. Its interface extends every supertype (`interface Shape extends Named, Scaled`), its `Impl` extends the `Impl` of the first one and implements the features and operations of the others itself, with their operation bodies, and the generated package registers every supertype, so `getESuperTypes()`, `getEAllStructuralFeatures()`, `eGet` and `eSet`, the type guards (`isScaled(shape)`) and XMI cover the features of all of them. Before, only the first supertype was generated and `shape.eGet(scale)` threw. A feature's ID in the generated `Ids` is its index in the class declaring it, as in EMF. Generated `eGet`, `eSet`, `eIsSet` and `eUnset` now dispatch on the feature's ID in the object's class (`EObjectImpl.eDerivedStructuralFeatureID()`); this changes every generated class, so regenerate, and the generated code needs the new `@typemf/core`. The Switch calls the cases of a class's supertypes in the order of EMF's generated Switch, nearest first, has a case for every class, abstract ones included, and dispatches an object of a class of another package as its class's first supertype, going to `defaultCase` when none belongs to the package; before, such an object reached the case of whichever class of the package had the same classifier ID. Two supertypes with a feature of the same name stop the generation, as EMF reports them as an error; a feature reached on two paths of a diamond counts once. A class with a generic supertype (`eGenericSuperTypes`) that is missing from its `eSuperTypes` stops the generation too, since the generated package would not register it; this concerns only packages built in code and passed to `generate()`, as loading an `.ecore` file adds a generic supertype to `eSuperTypes`. Generated `eSet` and `eUnset` of a feature of another class throw "The feature 'x' is not a valid changeable feature", as in EMF. A number passed to a generated `eBasicSetValue()` is the feature's ID in the object's class, which in a class with several supertypes can differ from the one in `Ids`.

### Patch Changes

- [#126](https://github.com/typemf/typemf/pull/126) [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201) Thanks [@bergerbd](https://github.com/bergerbd)! - Generated code no longer writes to `console`. A generated factory's `create` throws "The class 'X' is not a valid classifier." for a class it doesn't know, as EMF, instead of warning and creating a dynamic object. A generated `XPackageImpl.init(factory)` returns the package without a message when given its own factory again, and throws for another factory; replace a factory with `setEFactoryInstance()`. Generate the code again to get this.

- [#108](https://github.com/typemf/typemf/pull/108) [`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095) Thanks [@bergerbd](https://github.com/bergerbd)! - Generated code notifies as EMF: `eSet` of a many-valued feature clears the list and calls `addAll()`, notifying `REMOVE_MANY` and `ADD_MANY`; `eSet` and `eUnset` of a reference deliver their notifications after the change, merged with those of the other objects it changes; `eUnset` of a feature notifies a `SET` with the feature's default value, or `UNSET` if it is `unsettable`, and `eUnset` of a list never read notifies an empty `REMOVE_MANY`; `eSet` of the value a feature already has notifies a `SET` with the same old and new value. Generated code hands its notifications over with `eAddNotification()` instead of calling `eNotify()`, so an override of `eNotify()` sees each delivered notification once. Regenerate to get it; the generated code needs a `@typemf/core` with `EObjectImpl.eRunInChain()` and `eAddNotification()`. A feature annotation (`https://typemf.dev/generator/feature`) may give an `unset` body, which replaces the generated `eUnset` of the feature, as `get` and `set` replace the getter and setter. A custom `set` or `unset` body runs as one operation, so its notifications are delivered after its last change. A custom `set` body that calls `this.eNotify()` still works, but delivers at once, also within an operation; call `this.eAddNotification()` instead.

- [#119](https://github.com/typemf/typemf/pull/119) [`2cee61c`](https://github.com/typemf/typemf/commit/2cee61c143308a05d75287e529671fbc9beacb73) Thanks [@bergerbd](https://github.com/bergerbd)! - Features named `self`, `op0`, `op1`, … or `__proto__`, classes named `Ids`, `Name` or `NsURI`, and classes such as `A_b` next to a feature `b` of a class `A` now generate working code. Before, it did not compile, or mixed up the IDs. Where such a name is taken, the generated one gets a `_`: `Ids.Reference.self_` is the ID of the feature `self`, `getName_()` the accessor of the class `Name`. This changes names in code that compiled before: in `Ids`, the keys of features named `op0`, `op1`, …, `self_` or `op0_` get one more `_`; the accessor of a classifier `EClassifier` is now `getEClassifier_()`, so that `getEClassifier(name)` finds every classifier. Names that can't work, such as `first-name` or a class named `class`, now stop the generation with a message.

- [#118](https://github.com/typemf/typemf/pull/118) [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8) Thanks [@bergerbd](https://github.com/bergerbd)! - A reference typed Ecore's `EObject` (`eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject"`) keeps its type in the package that `loadEcorePackage` returns and in the generated package. Before, it had none, and a generated package could not load a document where such a reference leads into another file. Generate the code again to get the type; the generated TypeScript type stays `EObject`.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - A `set` or `unset` detail of the `https://typemf.dev/generator/feature` annotation on a many-valued feature stops the generation with an error that names the feature. Before, the body was ignored without a word.

- [#131](https://github.com/typemf/typemf/pull/131) [`dd9b396`](https://github.com/typemf/typemf/commit/dd9b396920b6c4e15d662348d92577c45b778aad) Thanks [@bergerbd](https://github.com/bergerbd)! - A redefined operation may now return another data type with the same TypeScript type, such as `EDoubleObject` in place of a data type whose `type` is `number`; before, the generation stopped with a name collision. A feature's getter can take the place of an inherited operation in the same way, and of several supertypes the last body counts. A required operation (lower bound 1 or `required="true"`) of a type such as `EDoubleObject`, whose TypeScript type is `number | undefined`, now returns `number`, as documented; a body that returns `undefined` there no longer compiles. An optional one returns `number | undefined` instead of `number | undefined | undefined`. A redefinition whose return type does not fit the inherited one, or that may return `undefined` in place of a required operation, is now reported with that cause instead of as a name collision; `MemberCollision` carries that text in its new field `message`, which replaces `reason`. A redefinition without a body inherits the body when its data type has the same Java class as the inherited one, as in EMF.
- Updated dependencies [[`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095), [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf), [`d59e0b8`](https://github.com/typemf/typemf/commit/d59e0b8d87621154b56913170e8b4926f4a4712e), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c), [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6), [`a89a278`](https://github.com/typemf/typemf/commit/a89a2784e8ab674cee85136d2d037ca1e3147154), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`1d196f7`](https://github.com/typemf/typemf/commit/1d196f7b1ebb34ca41adaec8108576aceb9572bc), [`dfdd2d0`](https://github.com/typemf/typemf/commit/dfdd2d091b47dbf1556636ddf8664c7a2e95d7e0), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca)]:
  - @typemf/core@0.13.0
  - @typemf/xmi@0.13.0
  - @typemf/node@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [[`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93)]:
  - @typemf/core@0.12.0
  - @typemf/node@0.12.0
  - @typemf/xmi@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [[`ac6418d`](https://github.com/typemf/typemf/commit/ac6418d7342687fb4b11a11736998b95d65a3827)]:
  - @typemf/xmi@0.11.0
  - @typemf/node@0.11.0
  - @typemf/core@0.11.0

## 0.10.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.1
  - @typemf/node@0.10.1
  - @typemf/xmi@0.10.1

## 0.10.0

### Minor Changes

- [#18](https://github.com/typemf/typemf/pull/18) [`a3a130d`](https://github.com/typemf/typemf/commit/a3a130dd3570ffd852b0c7f920b90d9cb1537dd5) Thanks [@bergerbd](https://github.com/bergerbd)! - Template sets can come from npm packages. A package declares them under `typemf.templateSets` in its `package.json`; the CLI finds the ones the project depends on, and `--template-set <package folder>` adds others (`--no-discover` turns discovery off). `registerTemplateSet` and `registerTemplateSets` do the same for programs.

  A template set can describe its options with a JSON Schema, which is checked before generating; the `typescript` set now rejects options it doesn't know. `generatorConfigSchema` builds the JSON Schema of a config file.

  Config files are now named `*.typemf-generator.json`, and the CLI reads `./typemf-generator.json` by default (was `./typemf-generator.config.json`).

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.0
  - @typemf/node@0.10.0
  - @typemf/xmi@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c), [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c)]:
  - @typemf/core@0.9.1
  - @typemf/xmi@0.9.1
  - @typemf/node@0.9.1

## 0.9.0

### Minor Changes

- [#14](https://github.com/typemf/typemf/pull/14) [`4afce8e`](https://github.com/typemf/typemf/commit/4afce8ed27ad955a5f863f6e6e318959d98644ef) Thanks [@bergerbd](https://github.com/bergerbd)! - A `.ecore` file can now use classifiers of another `.ecore` file. The generator loads the referenced file, and the new `package-imports` option says, by nsURI, where that package's generated code is: a folder relative to `outputDir`, or a module name. This also applies to data types of another package, which the generated package class previously looked up on Ecore's package. Supertypes from another package are reported as unsupported.

  References to Ecore's classes, such as `EModelElement`, are now imported from `@typemf/core` instead of from a file in the generated package that doesn't exist.

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.9.0
  - @typemf/node@0.9.0
  - @typemf/xmi@0.9.0

## 0.8.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.8.1
  - @typemf/node@0.8.1
  - @typemf/xmi@0.8.1

## 0.8.0

### Minor Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Convert data values consistently and exactly.

  - `ELong`/`ELongObject` and `EBigInteger` values are now `bigint`, so 64-bit values no longer lose precision above 2^53; `EBigDecimal` values are strings holding the exact decimal; `EDate` values are `Date` and `EByteArray` values are `Uint8Array` (hexadecimal in documents). Generated types change accordingly. **Breaking:** code that reads or writes an `ELong` attribute now uses `bigint`.
  - `EFactory.createFromString()` throws for a literal that is not a valid value of the data type, including out-of-range integers, instead of returning `NaN` or a rounded number. Booleans are read case-insensitively, `INF`/`-INF`/`NaN` are accepted for floating-point types, and an enum literal is checked against the enum. `convertToString()` returns `undefined` for `undefined`/`null`.
  - New `createFromString(eDataType, literal)` and `convertToString(eDataType, value)` functions convert with the factory of the data type's package, as EMF's `EcoreUtil` does. XMI and JSON now use them for every attribute value, so every data type converts the same way in both formats, including custom data types with their own factory. An invalid value in a document is recorded in `getErrors()` and leaves the attribute unset instead of aborting the load or storing a wrong value. JSON writes values it cannot represent exactly (a `bigint`, `NaN`, `Infinity`, a `Date`, bytes) as strings.
  - `EClassifier.getDefaultValue()` returns `0n` for `ELong` and an enum's first literal for an enum. Generated defaults are checked: an invalid `defaultValueLiteral` of a primitive attribute is a generation error.
  - The instance editor edits `bigint` attributes in a text field.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Generated packages no longer rebuild annotations that only steer code generation: EMF's GenModel annotations and the generator's own `https://typemf.dev/generator…` annotations (documentation, operation and feature bodies, imports) are left out of the runtime metamodel. Only a data type keeps its generator annotations, since generating another package that uses the data type reads its TypeScript type and import from them. This makes the runtime Ecore metamodel about 20% smaller.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Hide internals from the published API. Core's type declarations no longer contain members that only core itself uses: `associateRoot`/`dissociateRoot`, `Resource.eSetResourceSet()`, `BasicEList.basicAdd()`/`basicRemove()`, and `EObjectImpl.eInverseAdd()`/`eInverseRemove()`/`eBasicSetContainer()`/`eSetDirectResource()`/`eSetProxy()`/`eBasicDetachFromContainer()`, as well as the bootstrap-only `eBootstrapList()` of the metamodel classes. Generated classes no longer get an `eBootstrapList()` method, except when generating Ecore itself. Members that generated code calls (`eDidAdd`, `eDidRemove`, `eNotify`, `eBasicSetValue`, `getModelGeneration`, the ID setters) stay public and are documented as such. To add a resource to a resource set, use `ResourceSet.createResource()`.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Computed many-valued features, such as `EClass.getEAllStructuralFeatures()` and `getEAllAttributes()`, now return a read-only `UnmodifiableEList` that throws when changed. Before, changing the returned list silently altered what later calls returned until the model changed again. This also applies to many-valued features with a custom getter in generated packages.

### Patch Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Document the generated Ecore API: every metamodel class, feature and operation (`EClass.getEAllStructuralFeatures()`, `getFeatureID()`, `isSuperTypeOf()`, `ETypedElement.getUpperBound()` and so on) now has a doc comment, taken from `documentation` details in `Ecore.ecore`. Generated doc comments are wrapped at 100 columns.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - A user model with a class named `EClassifier`, `EStructuralFeature` or `EOperation` no longer gets Ecore's internal ID bookkeeping (`classifierId`, `featureId`, `containerClass`, `operationId`) generated into it, and its own operations of those names are generated normally. That bookkeeping is now only generated with the `generate-ecore` option. Template sets' `validate()` now also receives the generation options.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `getDefaultValue()` always returning `undefined`. `EClassifier.getDefaultValue()` is now `false` for `EBoolean` and `0` for the numeric primitive data types, matching what generated classes return for an unset attribute. `EStructuralFeature.getDefaultValue()` converts the feature's `defaultValueLiteral` with the factory of its type, and otherwise falls back to the type's default value. Generated packages now also set each feature's `defaultValueLiteral` in the runtime metamodel.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Shorten the internal comments of core and of generated packages to what the code does, removing notes about how it came about.
- Updated dependencies [[`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223)]:
  - @typemf/core@0.8.0
  - @typemf/xmi@0.8.0
  - @typemf/node@0.8.0

## 0.7.0

### Patch Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix every generated package (including `@typemf/core`'s own self-hosted Ecore metamodel) requiring `{Pkg}PackageImpl.eINSTANCE`/`.init()` to be touched before anything else could be used - `new EClassImpl().setName('Book')`, or any other direct construction of a generated class, previously threw `getEcorePackageRef() called before the EcorePackage singleton finished constructing itself.`

  The package singleton is now constructed lazily, on first use, through an initializer each `{Pkg}PackageImpl.ts` registers as a side effect of its own module being loaded - no code anywhere needs to explicitly reference `eINSTANCE` first just to make the metamodel exist. `@typemf/core`'s `package.json` is now marked `"sideEffects": true` so a bundler doesn't tree-shake that registration away.

  Also adds `{Factory}Impl.eINSTANCE` (e.g. `EcoreFactoryImpl.eINSTANCE`), matching EMF's own factory singleton accessor alongside the package's.

- Updated dependencies [[`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177)]:
  - @typemf/core@0.7.0
  - @typemf/xmi@0.7.0
  - @typemf/node@0.7.0

## 0.6.0

### Patch Changes

- [#5](https://github.com/typemf/typemf/pull/5) [`5123e20`](https://github.com/typemf/typemf/commit/5123e20130003e8eb4cdc9dd64376e312cd197aa) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix two related bugs around unresolved cross-document references (proxies):

  - Reading a feature of an unresolved proxy (e.g. `book.getAuthor().getName()` before the author's
    document has loaded) threw `Cannot read a feature of an unresolved proxy`. A proxy is now a
    real instance of the target class, created through its own factory, and returns that class's
    own normal default until resolved - no more throwing.
  - Adding an unresolved proxy to any reference that has an `eOpposite` threw for the same reason,
    which made loading a bidirectional cross-document reference fail outright (confirmed for XMI),
    and made opening a `.ecore` file with more than one classifier show only the first one in the
    TypeMF Instance Editor (the editor's own webview reconstructs containment children as
    unresolved proxies by default).
  - `ResourceSet.resolve()` located and returned the real, loaded object but never updated the
    reference that pointed at the proxy - a later read of the same feature still saw the stale
    proxy. New `ResourceSet.resolveFeature(container, feature)` resolves the current value and
    writes the resolved object back into `container`'s own feature, firing a `RESOLVE`
    notification.

  `ProxyEObjectImpl` is no longer exported; it is replaced by `createProxy()`/`getProxyURI()` in
  `@typemf/core`, used internally by `@typemf/xmi`, `@typemf/json` and `@typemf/generator`'s
  `.ecore` loader. Code that imported `ProxyEObjectImpl` directly should use these functions and
  the `EObject.eIsProxy()` check instead.

- Updated dependencies [[`5123e20`](https://github.com/typemf/typemf/commit/5123e20130003e8eb4cdc9dd64376e312cd197aa)]:
  - @typemf/core@0.6.0
  - @typemf/xmi@0.6.0
  - @typemf/node@0.6.0

## 0.5.1

### Patch Changes

- [#2](https://github.com/typemf/typemf/pull/2) [`522d426`](https://github.com/typemf/typemf/commit/522d426fd8de60f3427efa9cf26d194582176b83) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix generated TypeScript failing strict `tsc`/ESLint configs (`noImplicitOverride`, `@typescript-eslint/strictTypeChecked`/`stylisticTypeChecked`):

  - `*FactoryImpl.create()` now declares `override`, matching its base `EFactoryImpl.create()`.
  - Numeric ids (`getFeatureID()`, `getClassifierID()`) interpolated into thrown error messages are now wrapped in `String(...)`, satisfying `@typescript-eslint/restrict-template-expressions`.
  - Lazy list-cache initialization (`eBootstrapList`, many-valued feature getters) now uses `??=` instead of `if (!x) { x = ... }`, satisfying `@typescript-eslint/prefer-nullish-coalescing`.
  - `eBasicSetValue`'s `value` parameter, and the `Switch` class's stub `case*`/`defaultCase` parameters, are now named `_value`/`_object` instead of being marked with a `void` statement when genuinely unused - avoiding `@typescript-eslint/no-meaningless-void-operator` without disabling `noUnusedParameters`.
  - `*PackageImpl.ts` no longer unconditionally imports `EAttributeImpl`, `EReferenceImpl`, `EOperationImpl`, `EParameterImpl`, `EDataTypeImpl`, `EEnumImpl`, `EEnumLiteralImpl`, and `EAnnotationImpl` - each is only imported when the package actually contains that classifier/feature/annotation kind. `EFactoryImpl` is no longer imported at all, since it was never referenced in this file's body.

  Projects generating from a package with no enums, operations, annotations, or a class with zero features previously saw 1-3 `tsc` errors and dozens of ESLint errors in the generated output; all of the above are now clean by construction under a typical strict config.

- Updated dependencies []:
  - @typemf/core@0.5.1
  - @typemf/node@0.5.1
  - @typemf/xmi@0.5.1
