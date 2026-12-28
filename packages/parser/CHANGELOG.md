# @shapefile-ts/parser

## 0.1.0

### Minor Changes

- ac3cae0: Read the shapes of a `.shp` with `readShp`: points, multipoints, lines, polygons and multipatches, with Z and M. `polygonsOf` tells which holes are in which polygon, and `readPrj` gives the text of a `.prj`.
- b4e4b2f: Read whole shapefiles, from a zip or a list of files, with `readShapefiles` and `readShapefile`: the shapes with their attributes. `readDbf`, also in `@shapefile-ts/parser/dbf`, reads a table alone, in any encoding that a `.cpg` or the header names. Zips are read with a `ZipAdapter`, the same interface as in `@kml-ts/parser`.
