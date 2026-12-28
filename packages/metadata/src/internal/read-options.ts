import type { XmlReadOptions } from "@xmlez/adapter";

import type { MetadataReadOptions } from "../types.js";

/** ArcGIS writes empty elements for what is not filled in, so an empty number is none. */
export function readOptions({ onReport, errors }: MetadataReadOptions): XmlReadOptions {
  return {
    emptyScalars: "absent",
    ...(onReport !== undefined && { onReport }),
    ...(errors !== undefined && { errors }),
  };
}
