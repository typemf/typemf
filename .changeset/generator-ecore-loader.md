---
'@typemf/generator': minor
---

The generator reads `.ecore` files with `loadEPackage` of `@typemf/core` and no longer drops what it doesn't know: the exceptions of operations are kept, a generic supertype counts as a supertype, and a feature typed by a type parameter gets the type of the parameter's bound, or `EObject` for a reference. Any problem with a file now stops the generation, such as a reference to a class that does not exist, which was ignored before. A class named `EObject`, which was left out without a message, stops it too. The new key `isSet` of the annotation `https://typemf.dev/generator/feature` gives the body of a feature's `eIsSet`. A reference with a `get` body that uses its own field can now be set by its opposite. Removed: `buildEcoreMetaSchema` and `convertDynamicEcoreToTyped`.
