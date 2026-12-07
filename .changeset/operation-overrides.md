---
'@typemf/core': patch
---

`EClass.getOverride()` returns the override of the most specific class, as EMF: for `C extends B extends A`, where each has the operation `d()`, `C.getOverride(A.d)` is `C.d`, not `B.d`. `EOperation.isOverrideOf()` takes parameter types with the same Java class for the same, so a data type with the instance class `int` is the same as `EInt`.
