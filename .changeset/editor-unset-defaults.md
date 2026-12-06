---
'instance-editor': patch
---

The Instance Editor shows an unset attribute of a model with its default value, as EMF's editors do: `0` for a number, `false` for a boolean, the first literal of an enum, the `defaultValueLiteral` where the metamodel declares one. Setting an attribute to its default value unsets it, so it is not saved, unless the attribute is `unsettable`.
