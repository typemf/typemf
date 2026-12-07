---
'@typemf/core': patch
'@typemf/xmi': patch
---

An object whose ID attribute has a default value and was set to `undefined` has no ID, as in EMF. Before, references to it were saved as `undefined` and lost on the next load, in XMI and JSON.
