/**
 * Entry point `@shapefile-ts/metadata/arcgis`: only the metadata of ArcGIS.
 * Re-exports only.
 */
export { buildArcgisMetadata, parseArcgisMetadata } from "./internal/arcgis.js";
export { fieldNames } from "./internal/field-names.js";
export type * from "./arcgis-types.js";
export type * from "./field-names-types.js";
export type * from "./types.js";
