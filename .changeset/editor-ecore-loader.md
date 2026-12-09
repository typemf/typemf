---
'instance-editor': patch
---

The Instance Editor finds the classes of subpackages, and of other `.ecore` files that a picked `.ecore` file refers to, so the referenced file need not be picked too. Like the picked package, these packages are registered for the whole window, so that a saved file opens again. Files picked for missing metamodels can refer to each other in any order. Problems with a `.ecore` file are shown as warnings.
