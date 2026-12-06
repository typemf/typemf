---
'@typemf/xmi': patch
'@typemf/json': patch
---

`Resource.save()` of an XMI document leaves out an attribute whose data type has `serializable="false"`, as EMF does, which treats such an attribute as transient; before, its value was written. This holds for an enum with `serializable="false"` and for a many-valued attribute too. A JSON document leaves such an attribute out in the same way. A document that holds a value of such an attribute still loads it, as in EMF.
