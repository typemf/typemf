---
'instance-editor': patch
---

The Instance Editor picks the field of an attribute by its data type's Java class, so a data type with `instanceClassName="int"` gets a number field and one with `boolean` a checkbox, as `EInt` and `EBoolean` do. A character attribute gets a field for one character; emptying it gives `'\u0000'` for a `char` and unsets a `java.lang.Character`. Attributes of such data types show and save their values as numbers, booleans and characters, not as text, and "+ Add" on a character list starts with EMF's default `'\u0000'`, shown as an empty field.
