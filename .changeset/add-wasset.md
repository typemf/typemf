---
'@typemf/core': patch
'instance-editor': patch
---

`Notification.wasSet` of an `ADD` is now `false` when the list was empty before the add, also on the opposite end of a reference and in a container's list when a child's back-pointer is set, as in EMF; before, it was always `true`. A `SET` in a list (`EList.set()`) now has `wasSet` `false` when it replaces the feature's default value (`null` without a `defaultValueLiteral`), unless the feature is unsettable, as in EMF. `EStructuralFeature.getDefaultValue()` of a many-valued feature with a `defaultValueLiteral` now returns the literal's value, as in EMF; before, it was `undefined`. A `defaultValueLiteral` that is not a value of the feature's type now gives `undefined`, as in EMF, instead of throwing, and so does a literal on a data type that is not serializable. In the Instance Editor, opening an `.ecore` attribute whose default value literal is not a value of its type no longer fails.
