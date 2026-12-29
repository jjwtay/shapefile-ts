/** The types of whole documents of ISO, under names that say so. */
import type { FCFeatureCatalogue, MDMetadata, MIMetadata } from "./generated/iso.js";

/**
 * Metadata in ISO 19139. `kind` is the name of the root: `"MD_Metadata"`, or
 * `"MI_Metadata"` with the additions for imagery, which the US Census Bureau uses.
 * Properties have the names of the elements. Nothing is required, and what the
 * standard does not have is in `content` and `otherAttributes`.
 */
export type IsoMetadata = MDMetadata | MIMetadata;

/** A catalog of features and their fields in ISO 19110, such as a `.shp.ea.iso.xml`. */
export type IsoFeatureCatalogue = FCFeatureCatalogue;
