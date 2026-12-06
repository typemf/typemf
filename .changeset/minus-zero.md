---
'@typemf/core': patch
'@typemf/xmi': patch
'@typemf/json': patch
---

`-0` of an `EDouble` or `EFloat` is saved as `-0` in XMI and JSON, and `convertToString` gives `"-0"` for it. Before, it was saved as `0`, which loads back as `0`, so a feature set to `-0` was unset after reloading.
