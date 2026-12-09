---
'@typemf/json': patch
---

A same-document `$ref` whose path cannot be followed, such as one through an attribute (`#/0/books/0/title`) or past the end of a list, is recorded in `getErrors()` and the reference is left unset; the rest of the document still loads. Before, such a reference stored the attribute's value or made `load()` fail.
