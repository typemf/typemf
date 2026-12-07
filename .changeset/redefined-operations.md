---
'@typemf/generator': minor
---

A class can redefine an inherited operation, a feature's getter or setter can implement one (the feature `definition` an operation `getDefinition()`), and several supertypes can have the same operation. Before, each of these stopped the generation as a name collision. A redefinition without a body inherits the body, and of several supertypes the last body counts. Operations without a type now return `void` instead of `EObject | undefined`, and those with several values `EList<Item>` instead of `Item | undefined`, as in EMF; a body that returns something else no longer compiles. An overloaded operation without a type no longer throws after its body ran. An unchangeable feature `name` no longer collides with an operation `setName()`. Cases that still stop the generation are in the README.
