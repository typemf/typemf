# @typemf/core

## 0.13.0

### Minor Changes

- [#108](https://github.com/typemf/typemf/pull/108) [`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095) Thanks [@bergerbd](https://github.com/bergerbd)! - List operations notify as EMF's lists. `EList.addAll()` notifies one `ADD_MANY` for two or more added elements instead of an `ADD` per element, `clear()` one `REMOVE_MANY` (an empty one with `wasSet` `false` when the list was empty), and the new `removeAll(items)` removes every occurrence of the given elements and notifies one `REMOVE_MANY` with their former indexes; when `clear()` or `removeAll()` removes a single element, it notifies a `REMOVE`. `eSet` of a many-valued feature is `clear()` followed by `addAll()`, so `eSet(f, eGet(f))` now empties the list, as in EMF. The notifications of an operation (an `eSet`, `eUnset` or list method) are delivered after its last change, the changes to other objects first, and merged as in EMF: a child moved to another container notifies one `SET` from the old to the new container instead of two, and several removals from one list one `REMOVE_MANY`. `eUnset` of a single-valued feature notifies a `SET` with the feature's default value, as EMF; only an `unsettable` feature notifies `UNSET`, except Ecore's own `eType`, `eGenericType`, `instanceClassName` and `instanceTypeName`, which notify a `SET` to `undefined`, as EMF does. A listener of the `SET` of `eGenericType` now sees the new `eType`, as in EMF. `eSet` of the value a single-valued feature already has now notifies a `SET` whose `oldValue` equals its `newValue`, as EMF; before, it notified nothing. Changes hand their notifications over with the new protected `EObjectImpl.eAddNotification()`, and `eNotify()` only delivers: an override of `eNotify()` now sees each delivered notification once, after the operation and merged, instead of also every notification collected during it. `EObjectImpl.eNotificationRequired()` is now public, as EMF's, so that generated code builds a notification only when someone listens. Fixed: `addAll()` of another container's live list (`d.getBooks().addAll(s.getBooks())`) moved only every other element, also into a resource's contents, and `addAll()` of a list that is not unique to itself never returned. Implementations of the `EList` interface need `removeAll()`.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - Dynamic objects read and report unset attributes as EMF's. `eGet` of an unset single-valued attribute returns its default value (its `defaultValueLiteral`, otherwise the default of its type: `0`, `false`, the first enum literal) instead of `undefined`. `eIsSet` of an attribute that is not `unsettable` is `false` while the attribute holds its default, so `eSet` of the default leaves it unset, and XMI and JSON don't save it. `eSet(attribute, undefined)` unsets an attribute whose type has a default, and one without any default; an attribute with a default that its type lacks (`label : EString = "none"`) stays set without a value, as `eSet(attribute, null)` does in EMF. An ID attribute that holds its default (`code = 0`) therefore gives the object no ID, as `EcoreUtil.getID` in EMF. `eSet(reference, null)` unsets a reference. A notification names as `oldValue` what `eGet` gave before the change, so a change from unset names the default, and its `wasSet` is `false` for a feature that held its default. Fixed: a many-valued feature added to a class after an object of it was created gets an empty list instead of none.

- [#99](https://github.com/typemf/typemf/pull/99) [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb) Thanks [@bergerbd](https://github.com/bergerbd)! - `EList` behaves as EMF's lists. The new `set(index, item)` replaces an element in place: the old element leaves its container and opposite, the new one joins them, and listeners get one `SET` with the position. A many-valued attribute with `unique` set (the default) takes a value only once, as reference lists already did: `add()` and `addAll()` skip a duplicate and now return whether the list changed, `addAt()` and `set()` throw for one. Elements compare with `Object.is`, so `NaN` finds `NaN` and `0` and `-0` are different values, as in EMF. The new `addUnique(item)` appends without that check, for code that restores a list as it was stored. `addAt()`, `removeAt()`, `set()` and `move()` throw a `RangeError` for an index out of bounds instead of appending, returning `undefined` or, for a negative index, removing the last element; this holds for `Resource.getContents()` too. Moving an element updates values computed from the list's order, such as `EClass.getEAllStructuralFeatures()` and the feature IDs. A root of one resource that is added to a containment list leaves that resource instead of being claimed by both. `URI.resolve()` of a reference that is only a fragment (`#//@books.0`) points into the base document instead of its folder. Implementations of the `EList` interface need `set()` and `addUnique()`, and `add()` and `addAll()` return `boolean`.

- [#113](https://github.com/typemf/typemf/pull/113) [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6) Thanks [@bergerbd](https://github.com/bergerbd)! - Data types are known by their `instanceClassName`, as in EMF: a data type of your own converts, defaults and checks values as Ecore's data type with the same Java class, so a `Percent` with `instanceClassName="int"` has the default `0`, loads `pct="0"` as the number `0` (unset, and not saved again) and `isInstance` accepts numbers; `java.lang.Double` converts as `EDoubleObject`, `boolean` as `EBoolean`, `java.util.Date` as `EDate`. Before, such a type had no default and its values loaded as strings. The new `getEcoreDataType(dataType)` returns Ecore's data type a data type stands for; without `instanceClassName` it goes by the class EMF derives from `instanceTypeName` (`int`, or `java.util.Map` for `java.util.Map<K, V>`). `createFromString` and `convertToString` convert a data type without a package, or of a package without a factory (one read from a `.ecore` file without `setEFactoryInstance()`), with the factory of that Ecore data type instead of returning the text unchanged. Ecore's own data types now have their `instanceClassName` (`EcorePackage.eINSTANCE.getEInt().getInstanceClassName()` is `"int"`), as do `EStringToStringMapEntry` and the classifiers of generated packages. A data type without `instanceClassName` counts as Ecore's data type of the same name only in a package with Ecore's nsURI; one of a class Ecore has no data type for keeps its values as text, as before. `EChar` and `ECharacterObject` are written as the character's code (`c="65"` for `'A'`) and read as EMF reads them: a whole number as a code, other text as its first character, an empty text as an error; `EChar` has the default `'\u0000'`. Files from Eclipse with characters now load correctly. A document saved by TypeMF before with a digit as a character (`c="5"` for `'5'`) loads as the character with code 5 (U+0005), without a warning: change such values to their codes (`c="53"`) before opening the document. `EDate` is written in EMF's first format, in UTC (`2026-01-01T23:00:00.000+0000`), a year after 9999 without a sign as EMF (and one before 1 BC with ISO 8601's sign), and read in each of EMF's five formats, with an offset with or without a colon or `Z`, one to nine fraction digits, and a text without an offset (`2026-01-02`) as local time; Eclipse now reads TypeMF's dates exactly. Otherwise reading is strict: no one-digit fields, no overflow, no trailing text. Before, TypeMF wrote `…T23:00:00.000Z`, which Eclipse reads as local time, and read a date without a time as UTC.

- [#112](https://github.com/typemf/typemf/pull/112) [`a89a278`](https://github.com/typemf/typemf/commit/a89a2784e8ab674cee85136d2d037ca1e3147154) Thanks [@bergerbd](https://github.com/bergerbd)! - Large and deep models work. `EObject.eAllContents()` returns a lazy `TreeIterator` instead of an array, as EMF: it walks the contents in pre-order when you iterate it (`for … of`, `next()`), and its `prune()` skips the children of the object `next()` returned last. Use `[...obj.eAllContents()]` to get the array of before. The walk reads each object's children when it reaches them, so it sees the changes made during it where EMF sees them. Removing an object from a list the walk is going through skips elements or throws a `RangeError`, as EMF throws `IndexOutOfBoundsException`: to change the model during a walk, walk `[...obj.eAllContents()]`. `eContents()` and `eAllContents()` no longer throw `RangeError: Maximum call stack size exceeded` for an object with 200 000 children or a containment chain 50 000 deep. `EList.addAll()` of a unique list takes time in proportion to the list and the added elements (200 000 elements: under a second instead of 49 s), with the same result and the same `ADD_MANY` as before. `EList.contains()`, and with it `add()` and `addAt()`, no longer searches a containment list or a list whose opposite reference is single-valued once it holds more than 4 elements: as EMF, it asks the object for its container or its opposite, so building a model with `add()` in a loop takes linear time. Setting the single-valued end of such a reference in a loop (`book.eSet(author, a)`) takes linear time too: the list at the other end adds the object without searching, as EMF. As in EMF, it can then hold an object twice if the two ends were out of step, for example after `ResourceSet.resolveAll()` replaced a proxy in the list but not the proxy at the object's end. Implementations of the `EObject` interface need `eAllContents()` to return a `TreeIterator`.

- [#97](https://github.com/typemf/typemf/pull/97) [`dfdd2d0`](https://github.com/typemf/typemf/commit/dfdd2d091b47dbf1556636ddf8664c7a2e95d7e0) Thanks [@bergerbd](https://github.com/bergerbd)! - `ResourceSet.resolveAll()` replaces every proxy held by a resource, or by an object and its contents, with the object it stands for, loading the documents it needs, as EMF's `EcoreUtil.resolveAll`. It returns the proxies it could not replace, with the reason. `resolveFeature()` now also replaces the proxies of many-valued references. A replaced reference is saved with its target's current location, so it stays right when the target moves in its document. Both leave references with `resolveProxies` false alone, as EMF does. `resolveFeature()` now throws, after replacing what it can, for a proxy that stands for an object of the wrong type or is held by a containment reference, and leaves such proxies in place; it no longer leaves values computed from the old proxy stale (such as `getDefaultValue()` after resolving `eType`). `resolve()` still leaves the proxy in place. Implementations of the `ResourceSet` interface need the new `resolveAll()` method.

### Patch Changes

- [#105](https://github.com/typemf/typemf/pull/105) [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf) Thanks [@bergerbd](https://github.com/bergerbd)! - `Notification.wasSet` of an `ADD` is now `false` when the list was empty before the add, also on the opposite end of a reference and in a container's list when a child's back-pointer is set, as in EMF; before, it was always `true`. A `SET` in a list (`EList.set()`) now has `wasSet` `false` when it replaces the feature's default value (`null` without a `defaultValueLiteral`), unless the feature is unsettable, as in EMF. `EStructuralFeature.getDefaultValue()` of a many-valued feature with a `defaultValueLiteral` now returns the literal's value, as in EMF; before, it was `undefined`. A `defaultValueLiteral` that is not a value of the feature's type now gives `undefined`, as in EMF, instead of throwing, and so does a literal on a data type that is not serializable. In the Instance Editor, opening an `.ecore` attribute whose default value literal is not a value of its type no longer fails.

- [#107](https://github.com/typemf/typemf/pull/107) [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca) Thanks [@bergerbd](https://github.com/bergerbd)! - `URI.deresolve()` of a URI into the base document itself gives only the fragment (`#//@books.0`), or the empty reference without one, as EMF does, instead of repeating the file name. It always names the target's last segment, so the base's folder (`file:///ws/m/`) deresolves to `./` and `file:///ws/m` to `../m`; both used to give an empty reference, which resolves to the base document. Other folders are still reached with `../`. A first segment with a colon gets a `./` in front (`./a:b.xmi`), so it is not read as a scheme, and a URI on another Windows drive (`file:///D:/…` against `file:///C:/…`) is returned unchanged, as EMF does, instead of as a relative path (`../../../D:/…`) that Eclipse resolves to the wrong file. For `file:///…` URIs with normalized paths these results are EMF's; a URI with a host (`file://host/…`) and a path with `..` or `//` segments still differ.

- [#115](https://github.com/typemf/typemf/pull/115) [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9) Thanks [@bergerbd](https://github.com/bergerbd)! - Ecore's own package says what EMF's says in two more places. `isSerializable()` is `false` for `EDiagnosticChain`, `EEList`, `EEnumerator`, `EFeatureMap`, `EFeatureMapEntry`, `EInvocationTargetException`, `EMap`, `EResource`, `EResourceSet` and `ETreeIterator`. `isResolveProxies()` is `false` for the 23 references of Ecore that do not resolve proxies, such as `EModelElement.eAnnotations` and `EClass.eStructuralFeatures`, so `resolveAll` leaves them alone, as EMF does.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - `-0` of an `EDouble` or `EFloat` is saved as `-0` in XMI and JSON, and `convertToString` gives `"-0"` for it. Before, it was saved as `0`, which loads back as `0`, so a feature set to `-0` was unset after reloading.

## 0.12.0

### Minor Changes

- [#26](https://github.com/typemf/typemf/pull/26) [`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93) Thanks [@bergerbd](https://github.com/bergerbd)! - Extensions can provide readers for their own file types, and the Instance Editor handles references into such files. A module in `typemf.modules` declares its readers under `resourceFactories`, for example `"resourceFactories": { "uvl": "UvlResourceFactory" }`; the runtime registers the file extension at once and loads the module when the first such file is opened, so a model that refers to one can be opened before the providing extension is activated. `ResourceFactoryRegistry.getFileExtensions()` lists the extensions readers are registered for.

  The Instance Editor now loads the files a document refers to and shows the referenced objects, but saves only the document itself, so a read-only reader is never asked to save. Objects from other files, from registered metamodels and from Ecore itself are shown read-only, with a note saying where they belong, instead of accepting changes that would never be saved. A reference whose file has no reader or cannot be loaded no longer leaves an empty object: it is shown as unresolved with its URI and the reason, can be removed or replaced, and is saved exactly as it was read. **Link external…** offers every file type a reader is registered for, and the files already loaded for the document.

## 0.11.0

No changes in this release.

## 0.10.1

No changes in this release.

## 0.10.0

No changes in this release.

## 0.9.1

### Patch Changes

- [#16](https://github.com/typemf/typemf/pull/16) [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c) Thanks [@bergerbd](https://github.com/bergerbd)! - Name paths follow EMF's convention for repeated names: `//Problem/solve.1` is the second element named `solve`, such as an overloaded operation, and is written that way instead of by position. References to operations, parameters and enum literals of a `.ecore` file, also from JSON documents, are written as name paths and keep resolving after the elements are reordered.

- [#16](https://github.com/typemf/typemf/pull/16) [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c) Thanks [@bergerbd](https://github.com/bergerbd)! - EMF name paths now reach into subpackages at any depth, as in `#//api/Solution` or `other.ecore#//api/inner/Detail`, and can address any named element, such as an enum literal (`//Kind/OPEN`). Name and position segments can be mixed. When saving, a named Ecore element is written by name, as EMF does; it falls back to its position when a sibling has the same name.

  Same-document references are now written as EMF writes them: `eType="#//api/Solution"`, with a leading `#` and without a type, instead of `eType="ecore:EClass //api/Solution"`. Files in the old form still load.

## 0.9.0

No changes in this release.

## 0.8.1

No changes in this release.

## 0.8.0

### Minor Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Convert data values consistently and exactly.

  - `ELong`/`ELongObject` and `EBigInteger` values are now `bigint`, so 64-bit values no longer lose precision above 2^53; `EBigDecimal` values are strings holding the exact decimal; `EDate` values are `Date` and `EByteArray` values are `Uint8Array` (hexadecimal in documents). Generated types change accordingly. **Breaking:** code that reads or writes an `ELong` attribute now uses `bigint`.
  - `EFactory.createFromString()` throws for a literal that is not a valid value of the data type, including out-of-range integers, instead of returning `NaN` or a rounded number. Booleans are read case-insensitively, `INF`/`-INF`/`NaN` are accepted for floating-point types, and an enum literal is checked against the enum. `convertToString()` returns `undefined` for `undefined`/`null`.
  - New `createFromString(eDataType, literal)` and `convertToString(eDataType, value)` functions convert with the factory of the data type's package, as EMF's `EcoreUtil` does. XMI and JSON now use them for every attribute value, so every data type converts the same way in both formats, including custom data types with their own factory. An invalid value in a document is recorded in `getErrors()` and leaves the attribute unset instead of aborting the load or storing a wrong value. JSON writes values it cannot represent exactly (a `bigint`, `NaN`, `Infinity`, a `Date`, bytes) as strings.
  - `EClassifier.getDefaultValue()` returns `0n` for `ELong` and an enum's first literal for an enum. Generated defaults are checked: an invalid `defaultValueLiteral` of a primitive attribute is a generation error.
  - The instance editor edits `bigint` attributes in a text field.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Hide internals from the published API. Core's type declarations no longer contain members that only core itself uses: `associateRoot`/`dissociateRoot`, `Resource.eSetResourceSet()`, `BasicEList.basicAdd()`/`basicRemove()`, and `EObjectImpl.eInverseAdd()`/`eInverseRemove()`/`eBasicSetContainer()`/`eSetDirectResource()`/`eSetProxy()`/`eBasicDetachFromContainer()`, as well as the bootstrap-only `eBootstrapList()` of the metamodel classes. Generated classes no longer get an `eBootstrapList()` method, except when generating Ecore itself. Members that generated code calls (`eDidAdd`, `eDidRemove`, `eNotify`, `eBasicSetValue`, `getModelGeneration`, the ID setters) stay public and are documented as such. To add a resource to a resource set, use `ResourceSet.createResource()`.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Computed many-valued features, such as `EClass.getEAllStructuralFeatures()` and `getEAllAttributes()`, now return a read-only `UnmodifiableEList` that throws when changed. Before, changing the returned list silently altered what later calls returned until the model changed again. This also applies to many-valued features with a custom getter in generated packages.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - `EObject.eContents()` now returns a read-only snapshot that throws when changed, instead of a detached copy on which `add()` and `remove()` silently did nothing.

### Patch Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Document what the public API does: `EObject`, `EList`, `Notification`, `Resource`, `ResourceSet`, `EObjectSerializer`, the registries and the helper functions now describe their behavior, including details such as `Resource.load()` replacing already loaded contents, `ResourceSet.resolve()` throwing when a proxy cannot be resolved, and `eContents()` returning a copy. The `createInstanceOf` error message no longer refers to a nonexistent `EcoreParser`.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Document the generated Ecore API: every metamodel class, feature and operation (`EClass.getEAllStructuralFeatures()`, `getFeatureID()`, `isSuperTypeOf()`, `ETypedElement.getUpperBound()` and so on) now has a doc comment, taken from `documentation` details in `Ecore.ecore`. Generated doc comments are wrapped at 100 columns.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Generated packages no longer rebuild annotations that only steer code generation: EMF's GenModel annotations and the generator's own `https://typemf.dev/generator…` annotations (documentation, operation and feature bodies, imports) are left out of the runtime metamodel. Only a data type keeps its generator annotations, since generating another package that uses the data type reads its TypeScript type and import from them. This makes the runtime Ecore metamodel about 20% smaller.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `getDefaultValue()` always returning `undefined`. `EClassifier.getDefaultValue()` is now `false` for `EBoolean` and `0` for the numeric primitive data types, matching what generated classes return for an unset attribute. `EStructuralFeature.getDefaultValue()` converts the feature's `defaultValueLiteral` with the factory of its type, and otherwise falls back to the type's default value. Generated packages now also set each feature's `defaultValueLiteral` in the runtime metamodel.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Shorten the internal comments of core and of generated packages to what the code does, removing notes about how it came about.

## 0.7.0

### Minor Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Add `EObject.eResource()` - the Resource an object is part of, if any: its own if it's a root, otherwise its nearest containing root's. Matches real EMF's own public API, which this project previously worked around with a free function (`getResourceOf`, still exported, now a thin wrapper) kept outside the metamodel specifically to avoid this.

  `@typemf/xmi` and `@typemf/json` now call `target.eResource()` directly instead of importing `getResourceOf`.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix every generated package (including `@typemf/core`'s own self-hosted Ecore metamodel) requiring `{Pkg}PackageImpl.eINSTANCE`/`.init()` to be touched before anything else could be used - `new EClassImpl().setName('Book')`, or any other direct construction of a generated class, previously threw `getEcorePackageRef() called before the EcorePackage singleton finished constructing itself.`

  The package singleton is now constructed lazily, on first use, through an initializer each `{Pkg}PackageImpl.ts` registers as a side effect of its own module being loaded - no code anywhere needs to explicitly reference `eINSTANCE` first just to make the metamodel exist. `@typemf/core`'s `package.json` is now marked `"sideEffects": true` so a bundler doesn't tree-shake that registration away.

  Also adds `{Factory}Impl.eINSTANCE` (e.g. `EcoreFactoryImpl.eINSTANCE`), matching EMF's own factory singleton accessor alongside the package's.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix missing notifications: several EObjectImpl mutations updated storage silently, with no `onDidChange` notification, even though a real change happened.

  - `eInverseAdd` (an opposite reference gaining a value) now fires `ADD`/`SET`.
  - Clearing an opposite or an old container's reference during a move or detach now fires `REMOVE`/`SET` (one shared internal method, covering `eInverseRemove`, `eBasicMoveInto` and `eBasicDetachFromContainer` alike).
  - `EList.move(fromIndex, toIndex)` is new: reorders in place and fires a single `MOVE` notification instead of requiring a `REMOVE`+`ADD` pair to reorder at all.

  `instance-editor`'s write path (`SnapshotSerializer`/`EditRelay`) needed a matching fix: making these mutations observable exposed a latent gap where reconstructing one object's containment list could fire an opposite update on an already-reconstructed sibling, which the write path would relay to the host as if it were a real edit. `EditRelay` now suppresses relaying for the whole span of a snapshot's reconstruction, not just the object currently being populated.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Support relative references between documents - the form EMF writes by default for a cross-document reference between files in the same workspace (e.g. `href="other.xmi#Dune"`), instead of requiring (and always writing) an absolute URI.

  - `URI.parse()` no longer throws on a string with no scheme; it returns a relative `URI` (`isRelative()` true, `getScheme()` undefined). New `resolve(base)` makes it absolute against a base document's URI; new `deresolve(base)` computes the shortest relative form, the inverse of `resolve()`.
  - `@typemf/xmi` now resolves a relative `href` - both the `<feature href="..."/>` child-element form and the same-attribute form - against the document's own URI when reading, and writes a relative `href` (deresolved against the document's own URI) when saving a cross-document reference, instead of always reading/writing an absolute one.

  Loading a document with a relative, EMF-style `href` previously threw `Not a valid absolute URI`.

### Patch Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `eGet`/`eSet`/`eIsSet`/`eUnset` (every generated class, and `DynamicEObjectImpl`) accepting a feature that doesn't belong to the object's class and silently dispatching on its numeric id instead. Two unrelated classes can each declare a feature with the same id (e.g. both the first attribute of their own class); passing one class's feature to an instance of the other previously read or overwrote whichever of its own features happened to share that id.

  `eGet`/`eSet`/`eIsSet`/`eUnset` now throw `The feature '<name>' is not a valid feature` (matching EMF) when the feature isn't in `eClass().getEAllStructuralFeatures()`, instead of accepting it.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `EClassifier.isInstance(object)`, which previously returned `object instanceof EObjectImpl` for every classifier - `true` for any EObject regardless of its actual class, `false` for every data value (e.g. `EString.isInstance('text')` was `false`).

  `EClass.isInstance(object)` now checks `object` is an `EObject` whose class this class is a supertype of (`isSuperTypeOf`). `EDataType.isInstance(object)` checks `object`'s TypeScript type against the data type's known built-in Ecore name (`EString`, `EInt`/`ELong`/`EDouble`/`EFloat`/`EShort`/`EByte` and their `*Object` forms, `EBigInteger`, `EBoolean`/`EBooleanObject`, `EDate`); a custom data type with no special-cased name accepts any defined value, matching EMF's own permissive default for a type with no known Java class.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix a dynamic instance losing data when its `EClass` has two supertypes that each declare a feature with the same raw `featureID` (e.g. `Movable.position` and `Named.label`, each `id=1` within their own declaring class) - `eSet` on one silently overwrote the other's stored value.

  `EClass.getFeatureID(feature)` now returns the feature's position in `getEAllStructuralFeatures()` (unique across the whole class, including the multiple-inheritance case) instead of the feature's own, per-declaring-class id; `getEStructuralFeature(number)` is its exact inverse. `DynamicEObjectImpl` keys its storage by this id.

  Generated (non-dynamic) classes are unaffected - the TypeScript generator only ever produces single-inheritance classes, so this collision could only happen for a dynamic `EClass` with genuine multiple `eSuperTypes`.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `Resource.getContents()` not keeping content ownership consistent (EMF semantics: adding an object makes a resource its sole owner, and the list is unique):

  - Adding an object that is currently a root of a _different_ resource left it there too; it is now removed from that resource's contents first.
  - Adding an object that is currently contained in some other object's containment feature left it there too; it is now detached from that container first.
  - Adding the same root a second time duplicated it in the list; it is now a no-op.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `URI.createFileURI(path)` on a Windows-style path or a path with characters that need escaping: `createFileURI('C:\\Users\\a b\\m.xmi')` previously produced `file:///C:\Users\a b\m.xmi` - a mix of forward and backslashes with an un-encoded space, which `resolve()`/`deresolve()` (both split on `/`) and any consumer serializing the URI into text (e.g. an `href`) handled incorrectly or not at all.

  `createFileURI` now converts backslashes to forward slashes first (so a Windows `fsPath` becomes an ordinary absolute URI path, the same shape a POSIX path already had) and percent-encodes each path segment, leaving `:` unescaped so a drive letter still reads as `C:` rather than `C%3A` (matching Eclipse's own Windows file URIs). Decoding back to a native path at the filesystem boundary is unchanged - `@typemf/node`'s `fileURLToPath`-based conversion already handles it.

## 0.6.0

### Minor Changes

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

## 0.5.1

No changes in this release.
