---
'@typemf/core': patch
---

Ecore's own package says what EMF's says in two more places. `isSerializable()` is `false` for `EDiagnosticChain`, `EEList`, `EEnumerator`, `EFeatureMap`, `EFeatureMapEntry`, `EInvocationTargetException`, `EMap`, `EResource`, `EResourceSet` and `ETreeIterator`. `isResolveProxies()` is `false` for the 23 references of Ecore that do not resolve proxies, such as `EModelElement.eAnnotations` and `EClass.eStructuralFeatures`, so `resolveAll` leaves them alone, as EMF does.
