---
'@typemf/json': patch
---

A metamodel in JSON that has both `eType` and `eGenericType` for a feature, as TypeMF saved it before, keeps the generic type when it is loaded; before, the type arguments were lost.
