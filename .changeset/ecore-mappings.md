---
'@typemf/vscode-runtime': patch
'vscode-runtime': patch
---

Metamodels of the `typemf.ecoreMappings` setting can be used: before, files with their objects failed to load with "Could not create object". An entry also registers the subpackages of its file and the packages of the `.ecore` files it refers to, and the order of the entries doesn't matter. A package that is already registered for an nsURI stays; before, the entry replaced it. A file whose package has another nsURI than the entry gets a warning.
