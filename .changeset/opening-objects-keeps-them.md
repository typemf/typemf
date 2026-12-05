---
'instance-editor': patch
---

Opening or adding an object in the Instance Editor no longer removes it from the document. Opening an annotation, an object with a reference to its container (such as a book's `library`), or a feature reached by following a reference used to remove it from its container, mark the document as changed, and lose it on the next save. **+ Add** removed such a new annotation or book again right after creating it. The properties panel no longer lists references to the container, as in EMF's generated editors; the tree shows the relation.
