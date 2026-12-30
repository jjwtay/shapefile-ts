---
"@shapefile-ts/parser": minor
---

`openShapefile` and `openShapefiles` guess the encoding of Cyrillic and Greek text too, when no file names it. They look at the first 64 KB of the `.dbf`, which come with the request for its header, and `encoding` says what was found. `encoding: "windows-1252"` gives the text as before.

The names of the fields are read in that encoding as well. When you name such a field, as in the option `fields`, use its right name: `ГОРОД`, and no longer `ÃÎÐÎÄ`.
