/**
 * Public API entry point for @shapefile-ts/parser. Re-exports only.
 */
export { ShapefileError } from "./internal/error.js";
export { openShapefile } from "./internal/open-shapefile.js";
export { openShapefiles } from "./internal/open-shapefiles.js";
export { polygonsOf } from "./internal/polygons.js";
export { readDbf } from "./internal/read-dbf.js";
export { readPrj } from "./internal/read-prj.js";
export { readShapefile } from "./internal/read-shapefile.js";
export { readShapefiles } from "./internal/read-shapefiles.js";
export { readShp } from "./internal/read-shp.js";
export type * from "./dbf-types.js";
export type * from "./open-types.js";
export type * from "./report-types.js";
export type * from "./set-types.js";
export type * from "./types.js";
export type * from "./zip-types.js";
