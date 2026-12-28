/** The types that all kinds of metadata share. */
import type { XmlReadReport } from "@xmlez/adapter";

/** The text of a document, or the bytes of its file. */
export type MetadataInput = string | Uint8Array;

/** A format of metadata, as {@link metadataFormats} tells them apart. */
export type MetadataFormat = "arcgis" | "fgdc" | "iso19139" | "iso19110";

/** How metadata is read. */
export interface MetadataReadOptions {
  /**
   * Called for what the document has and the result does not. `path` tells where it
   * is, and `reason` why.
   */
  readonly onReport?: (report: XmlReadReport) => void;
  /**
   * What happens to a value that does not fit, such as a number that is none:
   * `"throw"` rejects the document, and `"report"` leaves the value out and tells
   * `onReport`, which is needed then.
   *
   * @defaultValue `"throw"`
   */
  readonly errors?: "throw" | "report";
}
