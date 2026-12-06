---
'@typemf/core': minor
---

Ecore's package has the `EObject` class, as in EMF: `EcorePackage.getEObject()`, with EMF's 15 operations in its metadata, `EcoreFactory.createEObject()` and `Ids.EObject`. It is the type of `EAnnotation.contents`, `EAnnotation.references` and `EFactory.create`, which had none. `getEObject().isInstance(object)` is `true` for every object; a class has `EObject` as a supertype only if its model says so, so `isSuperTypeOf` is `false` for most classes. A reference in a model typed Ecore's `EObject` now resolves its type. An `.ecore` file with an annotation that refers into another file, and a document with a child typed `EObject` without `xsi:type`, failed to load and now load. The classifier IDs (`Ids`, `getClassifierID()`) from `EOperation` on are one higher; those of `EOperation` to `ETypedElement` are now EMF's.
