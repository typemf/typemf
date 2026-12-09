---
'@typemf/generator': patch
---

Generated code no longer writes to `console`. A generated factory's `create` throws "The class 'X' is not a valid classifier." for a class it doesn't know, as EMF, instead of warning and creating a dynamic object. A generated `XPackageImpl.init(factory)` returns the package without a message when given its own factory again, and throws for another factory; replace a factory with `setEFactoryInstance()`. Generate the code again to get this.
