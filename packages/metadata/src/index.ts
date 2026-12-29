/**
 * Public API entry point for @shapefile-ts/metadata. Re-exports only.
 *
 * `/arcgis`, `/fgdc` and `/iso` are entry points with one format each. Only `/iso` has
 * the types of the parts of ISO, since some have the names of those of FGDC. The types
 * of both are generated; run `npm run generate` to rebuild them.
 */
export { buildArcgisMetadata, parseArcgisMetadata } from "./internal/arcgis.js";
export { buildFgdcMetadata, parseFgdcMetadata } from "./internal/fgdc.js";
export { fieldNames } from "./internal/field-names.js";
export {
  buildIsoFeatureCatalogue,
  buildIsoMetadata,
  parseIsoFeatureCatalogue,
  parseIsoMetadata,
} from "./internal/iso.js";
export { metadataFormats } from "./internal/metadata-formats.js";
export type * from "./arcgis-types.js";
export type * from "./fgdc-types.js";
export type * from "./field-names-types.js";
export type * from "./generated/fgdc.js";
export type * from "./iso-types.js";
export type * from "./types.js";
