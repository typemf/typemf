# @typemf/vscode-runtime

## 0.13.0

### Patch Changes

- [#124](https://github.com/typemf/typemf/pull/124) [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd) Thanks [@bergerbd](https://github.com/bergerbd)! - Metamodels of the `typemf.ecoreMappings` setting can be used: before, files with their objects failed to load with "Could not create object". An entry also registers the subpackages of its file and the packages of the `.ecore` files it refers to, and the order of the entries doesn't matter. A package that is already registered for an nsURI stays; before, the entry replaced it. A file whose package has another nsURI than the entry gets a warning.
- Updated dependencies [[`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095), [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf), [`d59e0b8`](https://github.com/typemf/typemf/commit/d59e0b8d87621154b56913170e8b4926f4a4712e), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c), [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6), [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca), [`a89a278`](https://github.com/typemf/typemf/commit/a89a2784e8ab674cee85136d2d037ca1e3147154), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`1d196f7`](https://github.com/typemf/typemf/commit/1d196f7b1ebb34ca41adaec8108576aceb9572bc), [`dfdd2d0`](https://github.com/typemf/typemf/commit/dfdd2d091b47dbf1556636ddf8664c7a2e95d7e0), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca)]:
  - @typemf/core@0.13.0
  - @typemf/xmi@0.13.0
  - @typemf/json@0.13.0
  - @typemf/node@0.13.0

## 0.12.0

### Minor Changes

- [#26](https://github.com/typemf/typemf/pull/26) [`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93) Thanks [@bergerbd](https://github.com/bergerbd)! - Extensions can provide readers for their own file types, and the Instance Editor handles references into such files. A module in `typemf.modules` declares its readers under `resourceFactories`, for example `"resourceFactories": { "uvl": "UvlResourceFactory" }`; the runtime registers the file extension at once and loads the module when the first such file is opened, so a model that refers to one can be opened before the providing extension is activated. `ResourceFactoryRegistry.getFileExtensions()` lists the extensions readers are registered for.

  The Instance Editor now loads the files a document refers to and shows the referenced objects, but saves only the document itself, so a read-only reader is never asked to save. Objects from other files, from registered metamodels and from Ecore itself are shown read-only, with a note saying where they belong, instead of accepting changes that would never be saved. A reference whose file has no reader or cannot be loaded no longer leaves an empty object: it is shown as unresolved with its URI and the reason, can be removed or replaced, and is saved exactly as it was read. **Link external…** offers every file type a reader is registered for, and the files already loaded for the document.

### Patch Changes

- Updated dependencies [[`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93)]:
  - @typemf/core@0.12.0
  - @typemf/json@0.12.0
  - @typemf/node@0.12.0
  - @typemf/xmi@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [[`ac6418d`](https://github.com/typemf/typemf/commit/ac6418d7342687fb4b11a11736998b95d65a3827)]:
  - @typemf/xmi@0.11.0
  - @typemf/json@0.11.0
  - @typemf/node@0.11.0
  - @typemf/core@0.11.0

## 0.10.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.1
  - @typemf/json@0.10.1
  - @typemf/node@0.10.1
  - @typemf/xmi@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.10.0
  - @typemf/json@0.10.0
  - @typemf/node@0.10.0
  - @typemf/xmi@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c), [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c), [`f02ac31`](https://github.com/typemf/typemf/commit/f02ac31cf1aa5177c178d1e5a98fbe256d00ec7c)]:
  - @typemf/json@0.9.1
  - @typemf/core@0.9.1
  - @typemf/xmi@0.9.1
  - @typemf/node@0.9.1

## 0.9.0

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.9.0
  - @typemf/json@0.9.0
  - @typemf/node@0.9.0
  - @typemf/xmi@0.9.0

## 0.8.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.8.1
  - @typemf/json@0.8.1
  - @typemf/node@0.8.1
  - @typemf/xmi@0.8.1

## 0.8.0

### Minor Changes

- [#10](https://github.com/typemf/typemf/pull/10) [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223) Thanks [@bergerbd](https://github.com/bergerbd)! - Open and save documents on virtual file systems, e.g. GitHub repositories opened through vscode.dev or "Remote Repositories": the runtime now registers a `UriConverter` backed by `vscode.workspace.fs` instead of Node's `fs`, handling every absolute URI. The editor no longer turns every picked or "Save As" destination into a `file:` URI from its `fsPath`; a non-`file:` destination keeps its own URI.

### Patch Changes

- Updated dependencies [[`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223)]:
  - @typemf/core@0.8.0
  - @typemf/json@0.8.0
  - @typemf/xmi@0.8.0
  - @typemf/node@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [[`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177)]:
  - @typemf/core@0.7.0
  - @typemf/xmi@0.7.0
  - @typemf/json@0.7.0
  - @typemf/node@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`5123e20`](https://github.com/typemf/typemf/commit/5123e20130003e8eb4cdc9dd64376e312cd197aa)]:
  - @typemf/core@0.6.0
  - @typemf/xmi@0.6.0
  - @typemf/json@0.6.0
  - @typemf/node@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.5.1
  - @typemf/json@0.5.1
  - @typemf/node@0.5.1
  - @typemf/xmi@0.5.1
