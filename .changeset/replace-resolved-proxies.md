---
'@typemf/core': minor
---

`ResourceSet.resolveAll()` replaces every proxy held by a resource, or by an object and its contents, with the object it stands for, loading the documents it needs, as EMF's `EcoreUtil.resolveAll`. It returns the proxies it could not replace, with the reason. `resolveFeature()` now also replaces the proxies of many-valued references. A replaced reference is saved with its target's current location, so it stays right when the target moves in its document. Both leave references with `resolveProxies` false alone, as EMF does. `resolveFeature()` now throws, after replacing what it can, for a proxy that stands for an object of the wrong type or is held by a containment reference, and leaves such proxies in place; it no longer leaves values computed from the old proxy stale (such as `getDefaultValue()` after resolving `eType`). `resolve()` still leaves the proxy in place. Implementations of the `ResourceSet` interface need the new `resolveAll()` method.
