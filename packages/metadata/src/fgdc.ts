/**
 * Entry point `@shapefile-ts/metadata/fgdc`: only the metadata of FGDC.
 * Re-exports only.
 */
export { buildFgdcMetadata, parseFgdcMetadata } from "./internal/fgdc.js";
export type * from "./fgdc-types.js";
export type * from "./generated/fgdc.js";
export type * from "./types.js";
