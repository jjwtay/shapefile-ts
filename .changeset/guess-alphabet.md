---
"@shapefile-ts/parser": minor
---

Guess the encoding of Cyrillic and Greek text when no file names it: Windows-1251, CP866, KOI8-R or Windows-1253. It was read as Windows-1252 before, which `encoding: "windows-1252"` still does. `openShapefile` does not guess these.
