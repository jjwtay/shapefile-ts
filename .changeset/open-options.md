---
"@shapefile-ts/parser": minor
---

Read only the shapes of an open shapefile with `records({ attributes: false })`, which reads nothing of the `.dbf`. The option `requests` of `openShapefile` says how many bytes there can be between parts that come with one request (`maxGap`), and how many requests can be made at once (`atOnce`).
