# Introduction

shapefile-ts is a set of TypeScript packages for shapefiles, the format of Esri that much geographic data is published in.

Shapefiles are read, whole or only a part of a large one, also from zips, written, and converted to and from GeoJSON. The [plan](https://github.com/jjwtay/shapefile-ts/blob/main/PLAN.md) has what comes and in which order.

```sh
npm install @shapefile-ts/parser @shapefile-ts/geojson @shapefile-ts/zip-adapter-fflate
```

```ts
import { toGeoJson } from "@shapefile-ts/geojson";
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const shapefiles = await readShapefiles(bytes, { zip: fflateAdapter });
for (const shapefile of shapefiles) {
  console.log(shapefile.name, shapefile.records.length, toGeoJson(shapefile));
}
```

| Package                                                                                                              | What it is for                                                                               |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@shapefile-ts/parser`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/parser)                           | Reads and writes shapefiles, whole or in part: the shapes, attributes and coordinate system. |
| [`@shapefile-ts/geojson`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/geojson)                         | Converts shapefiles of @shapefile-ts/parser to GeoJSON, and GeoJSON to shapefiles.           |
| [`@shapefile-ts/metadata`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/metadata)                       | Reads and writes the XML metadata of shapefiles, such as .shp.xml. It does nothing yet.      |
| [`@shapefile-ts/zip-adapter-fflate`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-fflate)   | Zip adapter for @shapefile-ts/parser backed by fflate: reads and writes zipped shapefiles.   |
| [`@shapefile-ts/zip-adapter-jszip`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-jszip)     | Zip adapter for @shapefile-ts/parser backed by JSZip: reads and writes zipped shapefiles.    |
| [`@shapefile-ts/zip-adapter-unzipit`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-unzipit) | Zip adapter for @shapefile-ts/parser backed by unzipit: reads zipped shapefiles.             |
| [`@shapefile-ts/zip-adapter-zip-js`](https://github.com/jjwtay/shapefile-ts/tree/main/packages/zip-adapter-zip-js)   | Zip adapter for @shapefile-ts/parser backed by zip.js: reads and writes zipped shapefiles.   |
