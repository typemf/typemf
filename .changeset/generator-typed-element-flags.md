---
'@typemf/generator': minor
---

`unique="false"` and `ordered="false"` of features, operations and parameters, `serializable="false"` of data types and enums and the `eKeys` of references in a `.ecore` file now reach the package that `loadEcorePackage` returns and the generated package. The generated package also has `interface="true"` of classes, the lower and upper bound of each operation and `resolveProxies="false"` of references. Before, all of these read as their defaults in the generated package. After the code is generated again, the list of an attribute with `unique="false"` accepts duplicates, as in EMF. A class with `interface="true"` is abstract in the generated package and the factory has no `create` method for it, as in EMF. A generated enum keeps `serializable="false"`, which EMF's generated code drops. The new detail `required="true"` of the `https://typemf.dev/generator` annotation on an operation leaves `undefined` out of its return type, whatever its lower bound.
