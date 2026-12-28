/**
 * Public API entry point for @shapefile-ts/parser. Re-exports only.
 */
export { ShapefileError } from "./internal/error.js";
export { polygonsOf } from "./internal/polygons.js";
export { readDbf } from "./internal/read-dbf.js";
export { readPrj } from "./internal/read-prj.js";
export { readShp } from "./internal/read-shp.js";
export type * from "./dbf-types.js";
export type * from "./report-types.js";
export type * from "./types.js";
