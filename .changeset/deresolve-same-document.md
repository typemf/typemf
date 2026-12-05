---
'@typemf/core': patch
---

`URI.deresolve()` of a URI into the base document itself gives only the fragment (`#//@books.0`), or the empty reference without one, as EMF does, instead of repeating the file name. It always names the target's last segment, so the base's folder (`file:///ws/m/`) deresolves to `./` and `file:///ws/m` to `../m`; both used to give an empty reference, which resolves to the base document. Other folders are still reached with `../`. A first segment with a colon gets a `./` in front (`./a:b.xmi`), so it is not read as a scheme, and a URI on another Windows drive (`file:///D:/…` against `file:///C:/…`) is returned unchanged, as EMF does, instead of as a relative path (`../../../D:/…`) that Eclipse resolves to the wrong file. For `file:///…` URIs with normalized paths these results are EMF's; a URI with a host (`file://host/…`) and a path with `..` or `//` segments still differ.
