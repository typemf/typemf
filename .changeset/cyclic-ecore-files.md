---
'@typemf/generator': minor
---

`.ecore` files that refer to each other can be generated, each with its own config and a `package-imports` entry for the other; before, the generation stopped. The generated packages can be used in either order. A reference's `eOpposite` and `eKeys` in another package are now kept in the generated package instead of being left out; generate the code again to get them.
