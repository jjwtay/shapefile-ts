import type { ShapefileInput, WriteShapefileOptions, WrittenShapefile } from "../write-types.js";
import { encodeText } from "./text.js";
import { writeDbf } from "./write-dbf.js";
import { writeQix } from "./write-qix.js";
import { writeShp } from "./write-shp.js";

/**
 * Writes the files of a shapefile: `.shp`, `.shx`, `.dbf`, `.cpg`, the `.prj` when
 * there is one, and a `.qix` with the option `qix`. {@link writeShapefiles} puts them into a zip.
 *
 * @param shapefile - The records, and what is known about their kind and fields. What
 * `readShapefile` gives can be written as it is.
 * @param options - What {@link writeShp} and {@link writeDbf} take.
 * @returns The content of the files by their extension, and the fields whose name had
 * to be changed. Without shapes, and without a `type`, it is a table alone.
 * @throws A {@link ShapefileError} for a file that would be too large, and, unless
 * `errors` is `"report"`, for a shape or a value that cannot be written.
 *
 * @example
 * ```ts
 * import { writeShapefile } from "@shapefile-ts/parser";
 *
 * const { files } = writeShapefile({
 *   records: [{ shape: { type: "point", x: 7.45, y: 46.95 }, attributes: { NAME: "Bern" } }],
 * });
 * files.shp; // Uint8Array
 * ```
 */
export function writeShapefile(
  shapefile: ShapefileInput,
  options: WriteShapefileOptions = {},
): WrittenShapefile {
  const { type = null, fields, prj } = shapefile;
  const records = [...shapefile.records];
  const shapes = records.map(({ shape = null }) => shape);
  const hasShapes = type !== null || shapes.some((shape) => shape !== null);
  const written = hasShapes ? writeShp(shapes, { ...options, type }) : undefined;
  const { dbf, cpg, renamed } = writeDbf(
    { records, ...(fields !== undefined && { fields }) },
    options,
  );
  return {
    files: {
      ...written,
      dbf,
      cpg,
      ...(prj !== undefined && { prj: encodeText(prj) }),
      ...(options.qix === true && written !== undefined && { qix: writeQix(written.shp) }),
    },
    renamed,
  };
}
