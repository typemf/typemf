---
'@typemf/json': patch
---

A character (`EChar`, `ECharacterObject`, or a data type of the class `char` or `java.lang.Character`) is written as its code (`"65"` for `'A'`), as in XMI and EMF. A document saved before with a letter (`"A"`) still loads. One saved before with a digit as a character (`"5"` for `'5'`) loads as the character with code 5 (U+0005), without a warning: change such values to their codes (`"53"`) before opening the document. Dates stay ISO 8601 (`2026-01-01T23:00:00.000Z`); EMF's form (`2026-01-01T23:00:00.000+0000`) is read too.
