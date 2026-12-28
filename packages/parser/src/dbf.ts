/**
 * Entry point @shapefile-ts/parser/dbf, for tables without shapes. Re-exports only.
 */
export { ShapefileError } from "./internal/error.js";
export { readDbf } from "./internal/read-dbf.js";
export { writeDbf } from "./internal/write-dbf.js";
export type * from "./dbf-types.js";
export type * from "./report-types.js";
export type {
  AttributesInput,
  FieldInput,
  RenamedField,
  RowInput,
  TableInput,
  WriteDbfOptions,
  WrittenDbf,
} from "./write-types.js";
