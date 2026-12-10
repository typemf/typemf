# @typemf/xmi

## 0.13.0

### Patch Changes

- [#122](https://github.com/typemf/typemf/pull/122) [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c) Thanks [@bergerbd](https://github.com/bergerbd)! - An object whose ID attribute has a default value and was set to `undefined` has no ID, as in EMF. Before, references to it were saved as `undefined` and lost on the next load, in XMI and JSON.

- [#99](https://github.com/typemf/typemf/pull/99) [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb) Thanks [@bergerbd](https://github.com/bergerbd)! - Loading a document keeps a value written twice in a unique attribute, and a reference written twice in a reference list without an opposite, as Eclipse does, and saves it back. A reference written twice in attribute form (`favs="//@books.0 //@books.0"`) was loaded once before. A reference list with an opposite now keeps the order of the document also when the other end comes first in it; before, a document saved with `writes="//@books.1 //@books.0"` came back as `//@books.0 //@books.1`. An href that is only a fragment (`#//@books.0`) now resolves into the same document.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - `-0` of an `EDouble` or `EFloat` is saved as `-0` in XMI and JSON, and `convertToString` gives `"-0"` for it. Before, it was saved as `0`, which loads back as `0`, so a feature set to `-0` was unset after reloading.

- [#124](https://github.com/typemf/typemf/pull/124) [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd) Thanks [@bergerbd](https://github.com/bergerbd)! - An `.ecore` file that has both `eType` and `eGenericType`, as TypeMF saved it before, keeps the generic type when it is loaded. A reference in the same document to an object of the wrong class, such as `eSuperTypes` to a data type, is an error, and the value is left out; before, it was set. The `xsi:schemaLocation` of an object of a subpackage names the subpackage (`library.ecore#//sub`), so that Eclipse can open the file.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - A single-valued reference written with several tokens (`next="a c"`) loads the last one, as EMF; before, it loaded the first. An attribute that is set without a value is no longer written as `label="null"`, so it loads back as its default, as in EMF.

- [#115](https://github.com/typemf/typemf/pull/115) [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9) Thanks [@bergerbd](https://github.com/bergerbd)! - `Resource.save()` of an XMI document leaves out an attribute whose data type has `serializable="false"`, as EMF does, which treats such an attribute as transient; before, its value was written. This holds for an enum with `serializable="false"` and for a many-valued attribute too. A JSON document leaves such an attribute out in the same way. A document that holds a value of such an attribute still loads it, as in EMF.

- [#107](https://github.com/typemf/typemf/pull/107) [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca) Thanks [@bergerbd](https://github.com/bergerbd)! - A reference into the document itself is saved as `href="#//@books.0"`, as Eclipse writes it, instead of with the document's file name, which went stale when the file was renamed. An empty `href=""`, which Eclipse writes for a reference to the document itself, loads as such a reference instead of failing the whole load. In a reference list that holds both an object of the document and an object of another file, the local one is written with its `#` again (`href="#//@books.0"`); before, it was written as `href="//@books.0"` and lost on loading. When such a reference has an opposite (also a transient one), loading replaces the proxy by the object, at its place in the list, as EMF does, instead of keeping both the proxy and the object the other end added, which made the list grow on every save and load. Same-document references are written as plain IDREFs (`readers="/"`), as Eclipse writes them, in every file except `.ecore` files; an ID with `:` or `#` keeps its `#` (`favourites="#pkg::A"`), since Eclipse and TypeMF would read it bare as a type name or a URI. `.ecore` files now write references into other documents as attributes, as Eclipse does (`eSuperTypes="#//A b.ecore#//B"`, `eType="ecore:EClass b.ecore#//B"`), instead of as `href` children. Both forms still load. A reference token whose type prefix is unknown (`featured="http://x/y"`) is left out with a load error, and the rest of the document loads; before, it failed the whole load.
- Updated dependencies [[`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095), [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf), [`d59e0b8`](https://github.com/typemf/typemf/commit/d59e0b8d87621154b56913170e8b4926f4a4712e), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c), [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6), [`a89a278`](https://github.com/typemf/typemf/commit/a89a2784e8ab674cee85136d2d037ca1e3147154), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`1d196f7`](https://github.com/typemf/typemf/commit/1d196f7b1ebb34ca41adaec8108576aceb9572bc), [`dfdd2d0`](https://github.com/typemf/typemf/commit/dfdd2d091b47dbf1556636ddf8664c7a2e95d7e0)]:
  - @typemf/core@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [[`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93)]:
  - @typemf/core@0.12.0

## 0.11.0

### Minor Changes

- [#22](https://github.com/typemf/typemf/pull/22) [`ac6418d`](https://github.com/typemf/typemf/commit/ac6418d7342687fb4b11a11736998b95d65a3827) Thanks [@bergerbd](https://github.com/bergerbd)! - Empty model files can be opened and edited, as VS Code's **New File** creates them. `@typemf/xmi` and `@typemf/json` load an empty or whitespace-only file as a document without roots instead of failing. The Instance Editor creates the root element when it opens such a file: an `EPackage` named after the file for `.ecore`, and an instance of a class you pick for `.xmi` and `.json`. The new root is an ordinary edit: the file is marked dirty, Undo removes the root again, and nothing is written until you save. A document without a root shows a **Create Root Element…** button.

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.11.0

## 0.10.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.0

## 0.9.1

### Patch Changes

- [#16](https://github.com/typemf/typemf/pull/16) [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c) Thanks [@bergerbd](https://github.com/bergerbd)! - Name paths follow EMF's convention for repeated names: `//Problem/solve.1` is the second element named `solve`, such as an overloaded operation, and is written that way instead of by position. References to operations, parameters and enum literals of a `.ecore` file, also from JSON documents, are written as name paths and keep resolving after the elements are reordered.

- [#16](https://github.com/typemf/typemf/pull/16) [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c) Thanks [@bergerbd](https://github.com/bergerbd)! - EMF name paths now reach into subpackages at any depth, as in `#//api/Solution` or `other.ecore#//api/inner/Detail`, and can address any named element, such as an enum literal (`//Kind/OPEN`). Name and position segments can be mixed. When saving, a named Ecore element is written by name, as EMF does; it falls back to its position when a sibling has the same name.

  Same-document references are now written as EMF writes them: `eType="#//api/Solution"`, with a leading `#` and without a type, instead of `eType="ecore:EClass //api/Solution"`. Files in the old form still load.

- Updated dependencies [[`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c), [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c)]:
  - @typemf/core@0.9.1

## 0.9.0

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.9.0

## 0.8.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.8.1

## 0.8.0

### Minor Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Convert data values consistently and exactly.

  - `ELong`/`ELongObject` and `EBigInteger` values are now `bigint`, so 64-bit values no longer lose precision above 2^53; `EBigDecimal` values are strings holding the exact decimal; `EDate` values are `Date` and `EByteArray` values are `Uint8Array` (hexadecimal in documents). Generated types change accordingly. **Breaking:** code that reads or writes an `ELong` attribute now uses `bigint`.
  - `EFactory.createFromString()` throws for a literal that is not a valid value of the data type, including out-of-range integers, instead of returning `NaN` or a rounded number. Booleans are read case-insensitively, `INF`/`-INF`/`NaN` are accepted for floating-point types, and an enum literal is checked against the enum. `convertToString()` returns `undefined` for `undefined`/`null`.
  - New `createFromString(eDataType, literal)` and `convertToString(eDataType, value)` functions convert with the factory of the data type's package, as EMF's `EcoreUtil` does. XMI and JSON now use them for every attribute value, so every data type converts the same way in both formats, including custom data types with their own factory. An invalid value in a document is recorded in `getErrors()` and leaves the attribute unset instead of aborting the load or storing a wrong value. JSON writes values it cannot represent exactly (a `bigint`, `NaN`, `Infinity`, a `Date`, bytes) as strings.
  - `EClassifier.getDefaultValue()` returns `0n` for `ELong` and an enum's first literal for an enum. Generated defaults are checked: an invalid `defaultValueLiteral` of a primitive attribute is a generation error.
  - The instance editor edits `bigint` attributes in a text field.

### Patch Changes

- Updated dependencies [[`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223)]:
  - @typemf/core@0.8.0

## 0.7.0

### Patch Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Add `EObject.eResource()` - the Resource an object is part of, if any: its own if it's a root, otherwise its nearest containing root's. Matches real EMF's own public API, which this project previously worked around with a free function (`getResourceOf`, still exported, now a thin wrapper) kept outside the metamodel specifically to avoid this.

  `@typemf/xmi` and `@typemf/json` now call `target.eResource()` directly instead of importing `getResourceOf`.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix loading not reporting problems the EMF way: both formats now record a diagnostic on `Resource.getErrors()`/`getWarnings()` and keep loading the rest of the document, instead of silently dropping data or throwing and aborting the whole load.

  - An unknown attribute/element (XMI) or key (JSON) is a warning - the value is dropped (as before; it would be lost on the next save regardless), but it's now visible instead of silent.
  - An unresolved same-document/same-resource reference is an error - the feature is left unset instead of the load throwing.
  - `@typemf/json` additionally reports invalid JSON, or a document missing a `$roots` array, as an error with zero roots instead of throwing a raw `SyntaxError`/`TypeError`.

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Support relative references between documents - the form EMF writes by default for a cross-document reference between files in the same workspace (e.g. `href="other.xmi#Dune"`), instead of requiring (and always writing) an absolute URI.

  - `URI.parse()` no longer throws on a string with no scheme; it returns a relative `URI` (`isRelative()` true, `getScheme()` undefined). New `resolve(base)` makes it absolute against a base document's URI; new `deresolve(base)` computes the shortest relative form, the inverse of `resolve()`.
  - `@typemf/xmi` now resolves a relative `href` - both the `<feature href="..."/>` child-element form and the same-attribute form - against the document's own URI when reading, and writes a relative `href` (deresolved against the document's own URI) when saving a cross-document reference, instead of always reading/writing an absolute one.

  Loading a document with a relative, EMF-style `href` previously threw `Not a valid absolute URI`.

- Updated dependencies [[`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177)]:
  - @typemf/core@0.7.0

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

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.5.1
