/**
 * Entry point @shapefile-ts/parser/dbf, for tables without shapes. Re-exports only.
 */
export { ShapefileError } from "./internal/error.js";
export { readDbf } from "./internal/read-dbf.js";
export type * from "./dbf-types.js";
export type * from "./report-types.js";
