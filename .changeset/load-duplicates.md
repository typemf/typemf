---
'@typemf/xmi': patch
'@typemf/json': patch
---

Loading a document keeps a value written twice in a unique attribute, and a reference written twice in a reference list without an opposite, as Eclipse does, and saves it back. A reference written twice in attribute form (`favs="//@books.0 //@books.0"`) was loaded once before. A reference list with an opposite now keeps the order of the document also when the other end comes first in it; before, a document saved with `writes="//@books.1 //@books.0"` came back as `//@books.0 //@books.1`. An href that is only a fragment (`#//@books.0`) now resolves into the same document.
