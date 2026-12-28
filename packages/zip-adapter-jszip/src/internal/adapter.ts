import type { WritableZipAdapter } from "@shapefile-ts/parser";
import JSZip from "jszip";

import { chunksOf, readWithin } from "./read-within.js";

/**
 * A {@link WritableZipAdapter} backed by [JSZip](https://stuk.github.io/jszip/),
 * for reading and writing zipped shapefiles with `@shapefile-ts/parser`.
 *
 * @example
 * ```ts
 * import { readShapefiles } from "@shapefile-ts/parser";
 * import { jszipAdapter } from "@shapefile-ts/zip-adapter-jszip";
 *
 * const shapefiles = await readShapefiles(bytes, { zip: jszipAdapter });
 * ```
 */
export const jszipAdapter: WritableZipAdapter = {
  async read(data) {
    const archive = await JSZip.loadAsync(data);
    return Object.values(archive.files)
      .filter((file) => !file.dir)
      .map((file) => ({
        path: file.name,
        bytes: ({ maxBytes = Infinity } = {}) =>
          maxBytes === Infinity ? file.async("uint8array") : readWithin(file, maxBytes),
        stream: ({ maxBytes = Infinity } = {}) => chunksOf(file, maxBytes),
      }));
  },
  write(files) {
    const archive = new JSZip();
    for (const file of files) {
      archive.file(file.path, file.bytes, { createFolders: false });
    }
    return archive.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  },
};
