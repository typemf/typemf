# @typemf/node

## 0.13.0

### Patch Changes

- Updated dependencies [[`f665207`](https://github.com/typemf/typemf/commit/f665207a63eb673ae704b0ff301af2b274232095), [`c510168`](https://github.com/typemf/typemf/commit/c510168803a29066039834b426f20f02d6b5fbbf), [`d59e0b8`](https://github.com/typemf/typemf/commit/d59e0b8d87621154b56913170e8b4926f4a4712e), [`3d221cc`](https://github.com/typemf/typemf/commit/3d221cc323908f49e760af045be3bb6be9c8c4ca), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`1aa359e`](https://github.com/typemf/typemf/commit/1aa359ed3cfef45e62a1f7b993505933ce923fd8), [`55ecd93`](https://github.com/typemf/typemf/commit/55ecd93b66978058a38abe3373d26c6762ad24c9), [`a553d1d`](https://github.com/typemf/typemf/commit/a553d1d68b641278336338fac8328c4fd46bb8cb), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`9215d87`](https://github.com/typemf/typemf/commit/9215d8730aeace7316391d67db206eac9869774c), [`d0bc56a`](https://github.com/typemf/typemf/commit/d0bc56af958ab052607b604d95f6d95bb98b71a6), [`a89a278`](https://github.com/typemf/typemf/commit/a89a2784e8ab674cee85136d2d037ca1e3147154), [`fe8d6ff`](https://github.com/typemf/typemf/commit/fe8d6ffc0974b07bcf0c42fd8bbf71513fafdedd), [`8443182`](https://github.com/typemf/typemf/commit/8443182c049c7790bd37d1242ef76e322efb459f), [`5ce05a6`](https://github.com/typemf/typemf/commit/5ce05a6e6d3bad8c9fa95e00c1630dfcc0b8c201), [`1d196f7`](https://github.com/typemf/typemf/commit/1d196f7b1ebb34ca41adaec8108576aceb9572bc), [`dfdd2d0`](https://github.com/typemf/typemf/commit/dfdd2d091b47dbf1556636ddf8664c7a2e95d7e0)]:
  - @typemf/core@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [[`3296951`](https://github.com/typemf/typemf/commit/3296951959b29565d790ac0f1cfd3a4a6a77ae93)]:
  - @typemf/core@0.12.0

## 0.11.0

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

### Patch Changes

- Updated dependencies [[`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223), [`131268d`](https://github.com/typemf/typemf/commit/131268d5bfe02c0870b61feb91a1323116601223)]:
  - @typemf/core@0.8.0

## 0.7.0

### Patch Changes

- [#8](https://github.com/typemf/typemf/pull/8) [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177) Thanks [@bergerbd](https://github.com/bergerbd)! - Fix `NodeFileUriConverter` failing to open a file whose URI doesn't look like a plain, already-decoded POSIX path: a Windows `fsPath`-derived URI (`c:\Users\...`) or a percent-encoded one (`a%20b`) previously used the URI's raw path text as-is, producing a path like `/c:\Users\...` that doesn't exist, or leaving `%20` undecoded.

  `pathFor` now converts through Node's own `fileURLToPath` instead of reading the URI's path directly - it already handles both cases correctly per platform (treating a backslash as a path separator, the same way the WHATWG URL parser does for every "special" scheme including `file`, and decoding percent-escapes).

- Updated dependencies [[`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177), [`b75a60a`](https://github.com/typemf/typemf/commit/b75a60aee5cbf52fdba713d451b56c753f89e177)]:
  - @typemf/core@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`5123e20`](https://github.com/typemf/typemf/commit/5123e20130003e8eb4cdc9dd64376e312cd197aa)]:
  - @typemf/core@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies []:
  - @typemf/core@0.5.1
