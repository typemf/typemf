# instance-editor

## 0.13.0

### Patch Changes

- [#105](https://github.com/typemf/typemf/pull/105) [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf) Thanks [@bergerbd](https://github.com/bergerbd)! - `Notification.wasSet` of an `ADD` is now `false` when the list was empty before the add, also on the opposite end of a reference and in a container's list when a child's back-pointer is set, as in EMF; before, it was always `true`. A `SET` in a list (`EList.set()`) now has `wasSet` `false` when it replaces the feature's default value (`null` without a `defaultValueLiteral`), unless the feature is unsettable, as in EMF. `EStructuralFeature.getDefaultValue()` of a many-valued feature with a `defaultValueLiteral` now returns the literal's value, as in EMF; before, it was `undefined`. A `defaultValueLiteral` that is not a value of the feature's type now gives `undefined`, as in EMF, instead of throwing, and so does a literal on a data type that is not serializable. In the Instance Editor, opening an `.ecore` attribute whose default value literal is not a value of its type no longer fails.

- [#124](https://github.com/typemf/typemf/pull/124) [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd) Thanks [@bergerbd](https://github.com/bergerbd)! - The Instance Editor finds the classes of subpackages, and of other `.ecore` files that a picked `.ecore` file refers to, so the referenced file need not be picked too. Like the picked package, these packages are registered for the whole window, so that a saved file opens again. Files picked for missing metamodels can refer to each other in any order. Problems with a `.ecore` file are shown as warnings.

- [#118](https://github.com/typemf/typemf/pull/118) [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8) Thanks [@bergerbd](https://github.com/bergerbd)! - The Instance Editor shows the references and contents of an annotation. For a reference typed Ecore's `EObject`, such as an annotation's references, the editor offers every object of the document or file to link (of a package without a file, such as Ecore, the classifiers, features and operations), and for a child typed `EObject`, such as an annotation's contents, every class to create. Update the TypeMF Runtime extension together with the editor: both number Ecore's classes, and the numbers have changed.

- [#113](https://github.com/typemf/typemf/pull/113) [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6) Thanks [@bergerbd](https://github.com/bergerbd)! - The Instance Editor picks the field of an attribute by its data type's Java class, so a data type with `instanceClassName="int"` gets a number field and one with `boolean` a checkbox, as `EInt` and `EBoolean` do. A character attribute gets a field for one character; emptying it gives `'\u0000'` for a `char` and unsets a `java.lang.Character`. Attributes of such data types show and save their values as numbers, booleans and characters, not as text, and "+ Add" on a character list starts with EMF's default `'\u0000'`, shown as an empty field.

- [#133](https://github.com/typemf/typemf/pull/133) [`bba1224`](https://github.com/typemf/typemf/commit/bba12244fea54e5c499edd7fd569b0319076133b) Thanks [@bergerbd](https://github.com/bergerbd)! - Opening `Ecore.ecore` in the Instance Editor no longer takes the factory away from TypeMF's Ecore package. Before, no other `.ecore` file loaded in that window any more, and **+ Add** failed in `.ecore` documents.

- [#107](https://github.com/typemf/typemf/pull/107) [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca) Thanks [@bergerbd](https://github.com/bergerbd)! - An unresolved reference into the document itself is shown by its fragment (`#//@books.9`), or by the document's file name when it has none, instead of with the document's file name in front.

- [#111](https://github.com/typemf/typemf/pull/111) [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f) Thanks [@bergerbd](https://github.com/bergerbd)! - The Instance Editor shows an unset attribute of a model with its default value, as EMF's editors do: `0` for a number, `false` for a boolean, the first literal of an enum, the `defaultValueLiteral` where the metamodel declares one. Setting an attribute to its default value unsets it, so it is not saved, unless the attribute is `unsettable`.

- [#96](https://github.com/typemf/typemf/pull/96) [`de5ddc3`](https://github.com/typemf/typemf/commit/de5ddc3f2d5f88dbfde8975b397eb38f5c3486d7) Thanks [@PandaHUN777](https://github.com/PandaHUN777)! - Opening an object through an opposite reference no longer duplicates it or changes its position in the Instance Editor's reference list.

- [#104](https://github.com/typemf/typemf/pull/104) [`aa2dbd8`](https://github.com/typemf/typemf/commit/aa2dbd8f8b47b67e5477a517153079ecd5109ade) Thanks [@bergerbd](https://github.com/bergerbd)! - Editing or removing an entry of a list that holds a value twice changes that entry in the saved document. Before, the document lost the first entry with the same value instead, and saved the list in another order. The remove button of a many-valued attribute removes the entry it is on, not the first one with its value. Changing an entry is one undo step instead of two.

- [#92](https://github.com/typemf/typemf/pull/92) [`74d43d5`](https://github.com/typemf/typemf/commit/74d43d5e7008915371cf1bc268fa6e36fce8dc47) Thanks [@bergerbd](https://github.com/bergerbd)! - Opening or adding an object in the Instance Editor no longer removes it from the document. Opening an annotation, an object with a reference to its container (such as a book's `library`), or a feature reached by following a reference used to remove it from its container, mark the document as changed, and lose it on the next save. **+ Add** removed such a new annotation or book again right after creating it. The properties panel no longer lists references to the container, as in EMF's generated editors; the tree shows the relation.

- [#99](https://github.com/typemf/typemf/pull/99) [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb) Thanks [@bergerbd](https://github.com/bergerbd)! - A many-valued attribute with `unique` set refuses a value it already holds. While you type a value that another entry holds, the entry shows it marked and does not save it, so you can type on; it goes back to the saved value when you leave the field. "+ Add" is disabled while the list already holds the default value. Lists that hold a duplicate, as loaded from a file, are shown and undone as they are.

## 0.12.0

### Minor Changes

- [#26](https://github.com/typemf/typemf/pull/26) [`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93) Thanks [@bergerbd](https://github.com/bergerbd)! - Extensions can provide readers for their own file types, and the Instance Editor handles references into such files. A module in `typemf.modules` declares its readers under `resourceFactories`, for example `"resourceFactories": { "uvl": "UvlResourceFactory" }`; the runtime registers the file extension at once and loads the module when the first such file is opened, so a model that refers to one can be opened before the providing extension is activated. `ResourceFactoryRegistry.getFileExtensions()` lists the extensions readers are registered for.

  The Instance Editor now loads the files a document refers to and shows the referenced objects, but saves only the document itself, so a read-only reader is never asked to save. Objects from other files, from registered metamodels and from Ecore itself are shown read-only, with a note saying where they belong, instead of accepting changes that would never be saved. A reference whose file has no reader or cannot be loaded no longer leaves an empty object: it is shown as unresolved with its URI and the reason, can be removed or replaced, and is saved exactly as it was read. **Link external…** offers every file type a reader is registered for, and the files already loaded for the document.

### Patch Changes

- [#24](https://github.com/typemf/typemf/pull/24) [`2b7f68e`](https://github.com/typemf/typemf/commit/2b7f68ed1dbccda21326fb89edf2fefeae5074ba) Thanks [@bergerbd](https://github.com/bergerbd)! - Deleting an element whose reference has an opposite, such as a parameter of an operation, no longer reports "Could not relay an edit to feature 'eOperation'". The Instance Editor now sends only the end of such a change that you edited, and the host updates the other end itself. A change that clears a single-valued feature is sent as an unset.

## 0.11.0

### Minor Changes

- [#22](https://github.com/typemf/typemf/pull/22) [`ac6418d`](https://github.com/typemf/typemf/commit/ac6418d7342687fb4b11a11736998b95d65a3827) Thanks [@bergerbd](https://github.com/bergerbd)! - Empty model files can be opened and edited, as VS Code's **New File** creates them. `@typemf/xmi` and `@typemf/json` load an empty or whitespace-only file as a document without roots instead of failing. The Instance Editor creates the root element when it opens such a file: an `EPackage` named after the file for `.ecore`, and an instance of a class you pick for `.xmi` and `.json`. The new root is an ordinary edit: the file is marked dirty, Undo removes the root again, and nothing is written until you save. A document without a root shows a **Create Root Element…** button.

## 0.10.1

### Patch Changes

- [#20](https://github.com/typemf/typemf/pull/20) [`00e418f`](https://github.com/typemf/typemf/commit/00e418f23997348377ca4cf843bf65391b0656c7) Thanks [@bergerbd](https://github.com/bergerbd)! - The extensions are published to the Visual Studio Marketplace with a Microsoft Entra ID login instead of a personal access token. 0.10.0 was never published to the Marketplace; this release publishes it.

## 0.10.0

### Minor Changes

- [#18](https://github.com/typemf/typemf/pull/18) [`a3a130d`](https://github.com/typemf/typemf/commit/a3a130dd3570ffd852b0c7f920b90d9cb1537dd5) Thanks [@bergerbd](https://github.com/bergerbd)! - A form editor for generator configs (`*.typemf-generator.json`). It picks the Ecore file and output folder, chooses a template set from the built-in one and those of the project's dependencies, edits the options of the template set as a form, and has a Generate button that asks before overwriting files. Editing the file as text gets completion and validation from a JSON Schema.

## 0.9.1

No changes in this release.

## 0.9.0

### Patch Changes

- [#14](https://github.com/typemf/typemf/pull/14) [`4afce8e`](https://github.com/typemf/typemf/commit/4afce8ed27ad955a5f863f6e6e318959d98644ef) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix "Link external…" hanging on "Loading…" when the Ecore package is picked from the registry. The webview now uses Ecore's own classifiers directly instead of rebuilding copies of them from the extension host. The same fix applies to the class picker for adding a child.

- [#14](https://github.com/typemf/typemf/pull/14) [`4afce8e`](https://github.com/typemf/typemf/commit/4afce8ed27ad955a5f863f6e6e318959d98644ef) Thanks [@bergerbd](https://github.com/bergerbd)! - Linking the type of an attribute now only offers data types, and linking the type of a reference only offers classes.

## 0.8.1

### Patch Changes

- [#12](https://github.com/typemf/typemf/pull/12) [`0166502`](https://github.com/typemf/typemf/commit/0166502cc6c08b5aa06139c8e298371e5bd82d09) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix "Link external…" hanging on "Loading…" when the Ecore package is picked from the registry. The webview now uses Ecore's own classifiers directly instead of rebuilding copies of them from the extension host. The same fix applies to the class picker for adding a child.

- [#12](https://github.com/typemf/typemf/pull/12) [`0166502`](https://github.com/typemf/typemf/commit/0166502cc6c08b5aa06139c8e298371e5bd82d09) Thanks [@bergerbd](https://github.com/bergerbd)! - Linking the type of an attribute now only offers data types, and linking the type of a reference only offers classes.

## 0.8.0

### Minor Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - "Link external..." can now pick a candidate from any registered package (Ecore itself, or anything the `typemf.ecoreMappings` setting dynamically registers at activation), not just a file browsed from disk. When at least one package is registered, a picker lets you choose between them and "Browse for a file...", which falls back to the previous file-dialog behavior.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Add undo and redo to the instance editor. Every edit (setting or unsetting a value, adding or removing a list element, adding a child) is now one step on VS Code's undo stack, so Ctrl+Z / Ctrl+Y work and the dirty marker clears when you undo back to the saved state. After an undo or redo the editor reloads its view from the document and keeps the tree's selection and expanded nodes.

### Patch Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Convert data values consistently and exactly.

  - `ELong`/`ELongObject` and `EBigInteger` values are now `bigint`, so 64-bit values no longer lose precision above 2^53; `EBigDecimal` values are strings holding the exact decimal; `EDate` values are `Date` and `EByteArray` values are `Uint8Array` (hexadecimal in documents). Generated types change accordingly. **Breaking:** code that reads or writes an `ELong` attribute now uses `bigint`.
  - `EFactory.createFromString()` throws for a literal that is not a valid value of the data type, including out-of-range integers, instead of returning `NaN` or a rounded number. Booleans are read case-insensitively, `INF`/`-INF`/`NaN` are accepted for floating-point types, and an enum literal is checked against the enum. `convertToString()` returns `undefined` for `undefined`/`null`.
  - New `createFromString(eDataType, literal)` and `convertToString(eDataType, value)` functions convert with the factory of the data type's package, as EMF's `EcoreUtil` does. XMI and JSON now use them for every attribute value, so every data type converts the same way in both formats, including custom data types with their own factory. An invalid value in a document is recorded in `getErrors()` and leaves the attribute unset instead of aborting the load or storing a wrong value. JSON writes values it cannot represent exactly (a `bigint`, `NaN`, `Infinity`, a `Date`, bytes) as strings.
  - `EClassifier.getDefaultValue()` returns `0n` for `ELong` and an enum's first literal for an enum. Generated defaults are checked: an invalid `defaultValueLiteral` of a primitive attribute is a generation error.
  - The instance editor edits `bigint` attributes in a text field.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `openCustomDocument` ignoring `openContext.backupId`: after a crash or a VS Code restart with hot exit, an unsaved document (saved or still untitled) was silently reopened from its last-saved state, or as a brand new, empty instance, discarding the backup `backupCustomDocument` had already written for it. The backup's content is now loaded instead, while the document keeps the exact same identity (file path, or the untitled uri) a normal open would have given it.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix a new model instance silently replacing an already-registered package: `openNewInstance` registered its (possibly dynamically loaded) package in the shared runtime registry unconditionally, overwriting whatever another extension, or an earlier new instance of the same dynamic metamodel, had registered under the same nsURI. It now registers only when nothing is registered under that nsURI yet.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Keep the editor in sync with the file: reverting a document now reloads the editor view (it kept showing the discarded state before), and a document changed outside the editor (git checkout, another editor) is reloaded automatically unless it has unsaved changes. Undo steps recorded before such a reload are skipped with a warning instead of acting on objects that no longer exist.

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Open and save documents on virtual file systems, e.g. GitHub repositories opened through vscode.dev or "Remote Repositories": the runtime now registers a `UriConverter` backed by `vscode.workspace.fs` instead of Node's `fs`, handling every absolute URI. The editor no longer turns every picked or "Save As" destination into a `file:` URI from its `fsPath`; a non-`file:` destination keeps its own URI.

## 0.7.0

### Patch Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix missing notifications: several EObjectImpl mutations updated storage silently, with no `onDidChange` notification, even though a real change happened.

  - `eInverseAdd` (an opposite reference gaining a value) now fires `ADD`/`SET`.
  - Clearing an opposite or an old container's reference during a move or detach now fires `REMOVE`/`SET` (one shared internal method, covering `eInverseRemove`, `eBasicMoveInto` and `eBasicDetachFromContainer` alike).
  - `EList.move(fromIndex, toIndex)` is new: reorders in place and fires a single `MOVE` notification instead of requiring a `REMOVE`+`ADD` pair to reorder at all.

  `instance-editor`'s write path (`SnapshotSerializer`/`EditRelay`) needed a matching fix: making these mutations observable exposed a latent gap where reconstructing one object's containment list could fire an opposite update on an already-reconstructed sibling, which the write path would relay to the host as if it were a real edit. `EditRelay` now suppresses relaying for the whole span of a snapshot's reconstruction, not just the object currently being populated.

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

## 0.5.1

No changes in this release.
