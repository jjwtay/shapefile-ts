/**
 * Public API entry point for @shapefile-ts/geojson. Re-exports only.
 */
export { fromGeoJson } from "./internal/from-geojson.js";
export { toFeature, toGeoJson } from "./internal/to-geojson.js";
export type * from "./from-types.js";
export type * from "./types.js";
