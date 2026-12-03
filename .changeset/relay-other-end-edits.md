---
'instance-editor': patch
---

Deleting an element whose reference has an opposite, such as a parameter of an operation, no longer reports "Could not relay an edit to feature 'eOperation'". The Instance Editor now sends only the end of such a change that you edited, and the host updates the other end itself. A change that clears a single-valued feature is sent as an unset.
