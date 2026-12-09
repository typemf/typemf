---
'@typemf/core': patch
---

- `resolveFragment` returns `undefined` for a positional path through a single-valued reference that is not set, as EMF's `Resource.getEObject` returns `null`, instead of failing with a `TypeError`. A segment through an attribute throws an `Error` instead of returning the attribute's value or failing with a `TypeError`.
- `URI.parse` lower-cases the scheme, as EMF: `HTTP://host/a.xmi` has the scheme `http`. `getPath()` and `parse()` document how they differ from EMF for an authority and a Windows drive letter.
