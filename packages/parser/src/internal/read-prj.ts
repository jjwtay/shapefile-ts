import { bytesOf } from "./bytes.js";
import { decodeText } from "./text.js";

/**
 * Reads the text of a `.prj` or `.qpj`: the coordinate system in WKT, as
 * `proj4` and other libraries take it. It is not checked.
 *
 * @param data - The content of the file.
 * @returns The text, without a byte order mark and the space around it. What
 * is not in UTF-8 is read as Windows-1252.
 *
 * @example
 * ```ts
 * import proj4 from "proj4";
 * import { readPrj, readShp } from "@shapefile-ts/parser";
 *
 * const { forward } = proj4(readPrj(prj), "EPSG:4326");
 * const shapes = readShp(shp, { project: (x, y) => forward([x, y]) });
 * ```
 */
export function readPrj(data: Uint8Array | ArrayBufferLike): string {
  return decodeText(bytesOf(data));
}
