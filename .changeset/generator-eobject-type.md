---
'@typemf/generator': patch
---

A reference typed Ecore's `EObject` (`eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject"`) keeps its type in the package that `loadEcorePackage` returns and in the generated package. Before, it had none, and a generated package could not load a document where such a reference leads into another file. Generate the code again to get the type; the generated TypeScript type stays `EObject`.
