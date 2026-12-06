---
'@typemf/xmi': patch
---

A single-valued reference written with several tokens (`next="a c"`) loads the last one, as EMF; before, it loaded the first. An attribute that is set without a value is no longer written as `label="null"`, so it loads back as its default, as in EMF.
