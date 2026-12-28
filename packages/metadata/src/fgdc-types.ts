/** The type of a whole document of FGDC, under a name that says so. */
import type { MetadataType } from "./generated/fgdc.js";

/**
 * Metadata of FGDC (CSDGM). Properties have the names of the elements, such as
 * `idinfo` for the identification. The types are made from the schema, but nothing is
 * required, since real documents leave much out. What the standard does not have is in
 * `content` and `otherAttributes`.
 */
export type FgdcMetadata = MetadataType;
