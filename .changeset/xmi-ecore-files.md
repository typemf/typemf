---
'@typemf/xmi': patch
---

An `.ecore` file that has both `eType` and `eGenericType`, as TypeMF saved it before, keeps the generic type when it is loaded. A reference in the same document to an object of the wrong class, such as `eSuperTypes` to a data type, is an error, and the value is left out; before, it was set. The `xsi:schemaLocation` of an object of a subpackage names the subpackage (`library.ecore#//sub`), so that Eclipse can open the file.
