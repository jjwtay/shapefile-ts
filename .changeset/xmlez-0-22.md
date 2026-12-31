---
"@shapefile-ts/metadata": patch
---

The paths that `onReport` and errors give for metadata of FGDC count the elements with the same name, also where different elements are mixed, such as the domains of a field: the second `edom` is now `attrdomv[0]/edom[1]`, also when a `udom` is between the two, and was `edom[2]`. What is read and written stays the same.
