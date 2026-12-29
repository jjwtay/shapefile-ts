/**
 * Entry point `@shapefile-ts/metadata/iso`: only the metadata of ISO, with the types
 * of all of its parts. Re-exports only.
 */
export {
  buildIsoFeatureCatalogue,
  buildIsoMetadata,
  parseIsoFeatureCatalogue,
  parseIsoMetadata,
} from "./internal/iso.js";
export type * from "./generated/iso.js";
export type * from "./iso-types.js";
export type * from "./types.js";
