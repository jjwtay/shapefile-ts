import type { ReadShpOptions, Shp, ShpRecord } from "../types.js";
import { bytesOf, viewOf } from "./bytes.js";
import { HEADER_BYTES, readHeader } from "./header.js";
import { readShape } from "./read-shape.js";
import { attempt, reporter } from "./reporter.js";
import { typeOfCode } from "./shape-types.js";

/** Before each record: its number and the length of its content. */
export const RECORD_HEADER_BYTES = 8;

/** Whether what begins at `at`, after the end that the header states, still is record `number`. */
export function isRecord(view: DataView, at: number, number: number): boolean {
  const contentAt = at + RECORD_HEADER_BYTES;
  if (contentAt + 4 > view.byteLength || view.getInt32(at) !== number) {
    return false;
  }
  const size = view.getInt32(at + 4) * 2;
  return (
    size >= 4 &&
    contentAt + size <= view.byteLength &&
    typeOfCode(view.getInt32(contentAt, true)) !== undefined
  );
}

/** Whether there are only zeros where the header of a record should be. */
function isPadding(view: DataView, at: number): boolean {
  return (
    at + RECORD_HEADER_BYTES <= view.byteLength &&
    view.getInt32(at) === 0 &&
    view.getInt32(at + 4) === 0
  );
}

/**
 * Reads a `.shp`: the shapes of a shapefile, without their attributes.
 *
 * What is wrong in the file but does no harm is repaired, and told to
 * `onReport`. The numbers in the file are checked against its size before
 * memory is taken for what they count.
 *
 * @param data - The content of the file.
 * @param options - What happens to records that cannot be read, and a function
 * that converts positions.
 * @returns The header, and every record.
 * @throws A {@link ShapefileError} when it is not a `.shp`, and, unless
 * `errors` is `"report"`, when a record cannot be read.
 *
 * @example
 * ```ts
 * import { readShp } from "@shapefile-ts/parser";
 *
 * const { header, records } = readShp(await file.arrayBuffer());
 * for (const { number, shape } of records) {
 *   if (shape?.type === "point") {
 *     console.log(number, shape.x, shape.y);
 *   }
 * }
 * ```
 */
export function readShp(data: Uint8Array | ArrayBufferLike, options: ReadShpOptions = {}): Shp {
  const bytes = bytesOf(data);
  const view = viewOf(bytes);
  const file = reporter(options, "shp", 0);
  const { header, statedBytes } = readHeader(view, file);
  const records: ShpRecord[] = [];
  let at = HEADER_BYTES;
  let isCutOff = false;
  while (at < bytes.length) {
    const offset = at;
    const number = records.length + 1;
    if (isPadding(view, at) || (at >= statedBytes && !isRecord(view, at, number))) {
      break;
    }
    const to = reporter(options, "shp", offset, number);
    const contentAt = at + RECORD_HEADER_BYTES;
    const size = contentAt <= bytes.length ? view.getInt32(at + 4) * 2 : 0;
    const end = contentAt + size;
    if (size < 0 || end > bytes.length) {
      isCutOff = true;
      attempt(options, () => to.fail("cutOff", "the file is cut off, or damaged"));
      break;
    }
    const shape = attempt(options, () =>
      readShape(bytes.subarray(contentAt, end), header.code, options.project, to),
    );
    records.push({ number, shape: shape ?? null });
    at = end;
  }
  if (!isCutOff && (statedBytes !== bytes.length || at !== bytes.length)) {
    file.report(
      "wrongLength",
      `The header states ${statedBytes} bytes, the file has ${bytes.length}, and its records end at ${at}`,
    );
  }
  return { header, records };
}
