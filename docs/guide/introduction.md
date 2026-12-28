# Introduction

shapefile-ts is a set of TypeScript packages for shapefiles, the format of Esri that much geographic data is published in.

**Nothing is on npm yet.** `@shapefile-ts/parser` reads the shapes and the coordinate system. The [plan](https://github.com/jjwtay/shapefile-ts/blob/main/PLAN.md) has what comes and in which order.

| Package                                                                                                              | What it is for                                                                             |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`@shapefile-ts/parser`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/parser)                           | Reads and writes shapefiles: the .shp, .shx, .dbf, .cpg, .prj and spatial indexes.         |
| [`@shapefile-ts/geojson`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/geojson)                         | Converts shapefiles of @shapefile-ts/parser to GeoJSON and back.                           |
| [`@shapefile-ts/metadata`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/metadata)                       | Reads and writes the XML metadata of shapefiles, such as .shp.xml.                         |
| [`@shapefile-ts/zip-adapter-fflate`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-fflate)   | Zip adapter for @shapefile-ts/parser backed by fflate: reads and writes zipped shapefiles. |
| [`@shapefile-ts/zip-adapter-jszip`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-jszip)     | Zip adapter for @shapefile-ts/parser backed by JSZip: reads and writes zipped shapefiles.  |
| [`@shapefile-ts/zip-adapter-unzipit`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-unzipit) | Zip adapter for @shapefile-ts/parser backed by unzipit: reads zipped shapefiles.           |
| [`@shapefile-ts/zip-adapter-zip-js`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-zip-js)   | Zip adapter for @shapefile-ts/parser backed by zip.js: reads and writes zipped shapefiles. |
