# vscode-runtime

## 0.13.0

### Patch Changes

- [#124](https://github.com/typemf/typemf/pull/124) [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd) Thanks [@bergerbd](https://github.com/bergerbd)! - Metamodels of the `typemf.ecoreMappings` setting can be used: before, files with their objects failed to load with "Could not create object". An entry also registers the subpackages of its file and the packages of the `.ecore` files it refers to, and the order of the entries doesn't matter. A package that is already registered for an nsURI stays; before, the entry replaced it. A file whose package has another nsURI than the entry gets a warning.

## 0.12.0

### Minor Changes

- [#26](https://github.com/typemf/typemf/pull/26) [`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93) Thanks [@bergerbd](https://github.com/bergerbd)! - Extensions can provide readers for their own file types, and the Instance Editor handles references into such files. A module in `typemf.modules` declares its readers under `resourceFactories`, for example `"resourceFactories": { "uvl": "UvlResourceFactory" }`; the runtime registers the file extension at once and loads the module when the first such file is opened, so a model that refers to one can be opened before the providing extension is activated. `ResourceFactoryRegistry.getFileExtensions()` lists the extensions readers are registered for.

  The Instance Editor now loads the files a document refers to and shows the referenced objects, but saves only the document itself, so a read-only reader is never asked to save. Objects from other files, from registered metamodels and from Ecore itself are shown read-only, with a note saying where they belong, instead of accepting changes that would never be saved. A reference whose file has no reader or cannot be loaded no longer leaves an empty object: it is shown as unresolved with its URI and the reason, can be removed or replaced, and is saved exactly as it was read. **Link external…** offers every file type a reader is registered for, and the files already loaded for the document.

## 0.11.0

No changes in this release.

## 0.10.1

### Patch Changes

- [#20](https://github.com/typemf/typemf/pull/20) [`00e418f`](https://github.com/typemf/typemf/commit/00e418f23997348377ca4cf843bf65391b0656c7) Thanks [@bergerbd](https://github.com/bergerbd)! - The extensions are published to the Visual Studio Marketplace with a Microsoft Entra ID login instead of a personal access token. 0.10.0 was never published to the Marketplace; this release publishes it.

## 0.10.0

No changes in this release.

## 0.9.1

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.1

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

No changes in this release.

## 0.6.0

No changes in this release.

## 0.5.1

No changes in this release.
