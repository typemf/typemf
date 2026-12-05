---
'instance-editor': patch
---

Editing or removing an entry of a list that holds a value twice changes that entry in the saved document. Before, the document lost the first entry with the same value instead, and saved the list in another order. The remove button of a many-valued attribute removes the entry it is on, not the first one with its value. Changing an entry is one undo step instead of two.
