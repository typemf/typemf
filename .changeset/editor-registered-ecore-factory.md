---
'instance-editor': patch
---

Opening `Ecore.ecore` in the Instance Editor no longer takes the factory away from TypeMF's Ecore package. Before, no other `.ecore` file loaded in that window any more, and **+ Add** failed in `.ecore` documents.
