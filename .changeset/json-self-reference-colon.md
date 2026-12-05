---
'@typemf/json': patch
---

A reference into the document itself that stays a proxy is saved with `./` in front of a file name with a colon (`./a:b.json#/0/books/9`); before, `a:b.json#…` was read back as a URI with the scheme `a` and no longer named the document.
