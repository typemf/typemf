---
'@typemf/core': patch
---

Core no longer writes to `console`, which not every JavaScript environment has:

- `EFactoryImpl.create` throws "The class 'X' is not a valid classifier." for a class of another package, as EMF, instead of warning and creating a dynamic object. For a class of its own package it creates a dynamic object without a message. Like `DynamicEFactoryImpl`, it now also creates an interface that is not abstract, as EMF; an abstract class still throws.
- `createFromString` and `convertToString` compare the data type's package with the factory's also when the factory has none, as EMF's reflective `EFactoryImpl`. A generated factory that is not yet set on its package therefore rejects its own data types, where EMF's generated factories convert them.
- `EcorePackageImpl.init(factory)` returns the package without a message when given its own factory again, and throws for another factory; replace a factory with `setEFactoryInstance()`.
