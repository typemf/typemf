---
'@typemf/generator': patch
---

Features named `self`, `op0`, `op1`, … or `__proto__`, classes named `Ids`, `Name` or `NsURI`, and classes such as `A_b` next to a feature `b` of a class `A` now generate working code. Before, it did not compile, or mixed up the IDs. Where such a name is taken, the generated one gets a `_`: `Ids.Reference.self_` is the ID of the feature `self`, `getName_()` the accessor of the class `Name`. This changes names in code that compiled before: in `Ids`, the keys of features named `op0`, `op1`, …, `self_` or `op0_` get one more `_`; the accessor of a classifier `EClassifier` is now `getEClassifier_()`, so that `getEClassifier(name)` finds every classifier. Names that can't work, such as `first-name` or a class named `class`, now stop the generation with a message.
