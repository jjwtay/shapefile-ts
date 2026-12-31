# @shapefile-ts/parser

## 0.10.1

No changes in this release.

## 0.10.0

### Minor Changes

- 6a70133: `openShapefile` and `openShapefiles` guess the encoding of Cyrillic and Greek text too, when no file names it. They look at the first 64 KB of the `.dbf`, which come with the request for its header, and `encoding` says what was found. `encoding: "windows-1252"` gives the text as before.

  The names of the fields are read in that encoding as well. When you name such a field, as in the option `fields`, use its right name: `ГОРОД`, and no longer `ÃÎÐÎÄ`.

## 0.9.0

### Minor Changes

- 1fc4eae: Guess the encoding of Cyrillic and Greek text when no file names it: Windows-1251, CP866, KOI8-R or Windows-1253. It was read as Windows-1252 before, which `encoding: "windows-1252"` still does. `openShapefile` does not guess these.

## 0.8.1

### Patch Changes

- d787f79: Read the dates of a `.dbf` faster.
- dae972b: Read the text and the rows of a `.dbf` faster.

## 0.8.0

### Minor Changes

- 0c2dc81: Leave out the records of an open shapefile that you have already, with the option `without` of `records`. Nothing is read of them.

## 0.7.0

### Minor Changes

- e6a9f66: Read only the shapes of an open shapefile with `records({ attributes: false })`, which reads nothing of the `.dbf`. The option `requests` of `openShapefile` says how many bytes there can be between parts that come with one request (`maxGap`), and how many requests can be made at once (`atOnce`).

  The first search in a box reads small records once, and not twice, which is up to half of the bytes and requests.

## 0.6.0

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

### Minor Changes

- efda3e2: Read memos from `.dbt` and `.fpt` files, the fields of FoxPro (`I`, `B`, `Y`, `T` and `V`), and the `.sbn` index of ArcGIS. Write the `.qix` index with `writeQix`, or with the option `qix` of `writeShapefile`. `readCrs` tells the name, the unit and the EPSG code of a `.prj`, `wktOfEpsg` gives the text for common systems, and `parseWkt` and `formatWkt` read and write it as a tree.

## 0.3.0

### Minor Changes

- 28351ea: Write shapefiles: `writeShapefiles` makes a zip, `writeShapefile` the content of the files, and `writeShp` and `writeDbf` only the shapes or a table. Fields are worked out from the values, and what does not fit is reported. `fromGeoJson` converts GeoJSON, with a shapefile for each kind of geometry.

## 0.2.0

### Minor Changes

- 6f8b28b: Read a part of a large shapefile with `openShapefile`: records by their numbers, or those in a box, from bytes, a `Blob` or `File`, or a function that reads a range, such as from a server. It uses the `.shx` and the `.qix`, and works without them. `openShapefiles` does the same for a list of files.

## 0.1.0

### Minor Changes

- ac3cae0: Read the shapes of a `.shp` with `readShp`: points, multipoints, lines, polygons and multipatches, with Z and M. `polygonsOf` tells which holes are in which polygon, and `readPrj` gives the text of a `.prj`.
- b4e4b2f: Read whole shapefiles, from a zip or a list of files, with `readShapefiles` and `readShapefile`: the shapes with their attributes. `readDbf`, also in `@shapefile-ts/parser/dbf`, reads a table alone, in any encoding that a `.cpg` or the header names. Zips are read with a `ZipAdapter`, the same interface as in `@kml-ts/parser`.
