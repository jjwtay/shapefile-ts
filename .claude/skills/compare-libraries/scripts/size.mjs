/** Bundles every library for the browser, minified. Writes `results/size.json`, in bytes with gzip. */
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

import { build } from "esbuild";

const parser = (names) => `export { ${names} } from "@shapefile-ts/parser";`;
const TO_GEOJSON = 'export { toGeoJson } from "@shapefile-ts/geojson";';
const FROM_GEOJSON = 'export { fromGeoJson } from "@shapefile-ts/geojson";';
const FFLATE = 'export { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";';

const ENTRIES = {
  "shapefile-ts, shapes and attributes": parser("readShapefile"),
  "shapefile-ts, to GeoJSON": parser("readShapefile") + TO_GEOJSON,
  "shapefile-ts, zips to GeoJSON": parser("readShapefiles") + TO_GEOJSON + FFLATE,
  "shapefile-ts, only a part": parser("openShapefile"),
  "shapefile-ts, from GeoJSON to a zip": parser("writeShapefiles") + FROM_GEOJSON + FFLATE,
  "shapefile-ts, all of these":
    parser("readShapefiles, openShapefile, writeShapefiles") + TO_GEOJSON + FROM_GEOJSON + FFLATE,
  "shapefile-ts, only a table": 'export { readDbf } from "@shapefile-ts/parser/dbf";',
  "shpjs, zips to GeoJSON, with proj4": 'export { default } from "shpjs";',
  "shapefile, to GeoJSON": 'export { read } from "shapefile";',
  "loaders.gl, to GeoJSON":
    'export { load } from "@loaders.gl/core"; export { ShapefileLoader } from "@loaders.gl/geospatial/shapefile/bundled";',
  "rodeo, read zips and write, without WebAssembly":
    'export { shp } from "@rodeo.build/shapefile";',
  "ts-shapefile, to GeoJSON": 'export { ShapeFeatureReader } from "ts-shapefile";',
  "shapefile-wasm, zips to GeoJSON": 'export { readShapefileZip } from "@crmackey/shapefile-wasm";',
  "shp-kit, zips to GeoJSON, with proj4": 'export { shpReadZip } from "shp-kit";',
  "shp-write, from GeoJSON to a zip": 'export { zip } from "@mapbox/shp-write";',
  "dbase-reader, only a table": 'export { parseDbf } from "dbase-reader";',
};

const gzip = (bytes) => gzipSync(bytes, { level: 9 }).length;
const sizes = {};
await Promise.all(
  Object.entries(ENTRIES).map(async ([name, contents]) => {
    try {
      const { outputFiles } = await build({
        stdin: { contents, resolveDir: process.cwd() },
        bundle: true,
        minify: true,
        format: "esm",
        platform: "browser",
        // shp-kit asks for them, and only uses them in Node.js.
        external: ["fs", "path"],
        write: false,
        logLevel: "silent",
      });
      sizes[name] = gzip(outputFiles[0].contents);
    } catch (error) {
      sizes[name] = `error: ${error.message.slice(0, 200).replaceAll("\n", " ")}`;
    }
  }),
);
// It does not bundle: this is the file that its own web page loads.
sizes["mapshaper, all of it"] = gzip(readFileSync("node_modules/mapshaper/www/mapshaper.js"));

const names = [...Object.keys(ENTRIES), "mapshaper, all of it"];
writeFileSync(
  "results/size.json",
  JSON.stringify(Object.fromEntries(names.map((name) => [name, sizes[name]]))),
);
