/**
 * Public API entry point for @shapefile-ts/parser. Re-exports only.
 */
export { ShapefileError } from "./internal/error.js";
export { openShapefile } from "./internal/open-shapefile.js";
export { openShapefiles } from "./internal/open-shapefiles.js";
export { wktOfEpsg } from "./internal/known-systems.js";
export { formatWkt, parseWkt } from "./internal/parse-wkt.js";
export { polygonsOf } from "./internal/polygons.js";
export { readCrs } from "./internal/read-crs.js";
export { readDbf } from "./internal/read-dbf.js";
export { readPrj } from "./internal/read-prj.js";
export { readShapefile } from "./internal/read-shapefile.js";
export { readShapefiles } from "./internal/read-shapefiles.js";
export { readShp } from "./internal/read-shp.js";
export { writeDbf } from "./internal/write-dbf.js";
export { writeQix } from "./internal/write-qix.js";
export { writeShapefile } from "./internal/write-shapefile.js";
export { writeShapefiles } from "./internal/write-shapefiles.js";
export { writeShp } from "./internal/write-shp.js";
export type * from "./dbf-types.js";
export type * from "./open-types.js";
export type * from "./report-types.js";
export type * from "./set-types.js";
export type * from "./types.js";
export type * from "./write-types.js";
export type * from "./wkt-types.js";
export type * from "./zip-types.js";
