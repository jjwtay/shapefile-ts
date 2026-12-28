import type { TableInput, WriteDbfOptions, WrittenDbf } from "../write-types.js";
import { dayOf } from "./dates.js";
import { fieldsFor, valueIn } from "./dbf-fields.js";
import { namesInFile } from "./dbf-names.js";
import { formatValue } from "./format-value.js";
import { checkSize } from "./limits.js";
import { attempt, reporter } from "./reporter.js";
import { encodeText } from "./text.js";

const SPACE = 0x20;
const DELETED = 0x2a;
const END_OF_FIELDS = 0x0d;
const END_OF_FILE = 0x1a;
/** What the header can state for its own length, and for that of a row. */
const MAX_16_BITS = 65_535;

/** The bytes of the header for the day: the year from 1900, the month and the day. */
function dateBytes(date: string): number[] {
  const [year, month, day] = dayOf(date) ?? [];
  if (year === undefined || Number(year) < 1900 || Number(year) > 2155) {
    throw new TypeError(`${date} is not a day such as 2026-12-28, from 1900 to 2155`);
  }
  return [Number(year) - 1900, Number(month), Number(day)];
}

/**
 * Writes a `.dbf`, and the `.cpg` that says that its text is in UTF-8.
 *
 * What is not said about the fields is worked out from the values: text such as
 * `2026-12-28` in all rows becomes dates, and numbers keep all of their digits.
 *
 * @param table - The rows, and the fields when their types or widths matter.
 * @param options - The day in the header, and what happens to values that cannot be
 * in their field.
 * @returns The content of both files, and the fields whose name had to be changed:
 * a name has at most 10 bytes.
 * @throws A {@link ShapefileError} for a file that would be too large, and, unless
 * `errors` is `"report"`, for a value that its field cannot have.
 *
 * @example
 * ```ts
 * import { writeDbf } from "@shapefile-ts/parser/dbf";
 *
 * const { dbf, cpg } = writeDbf({
 *   fields: [{ name: "NAME", type: "C", width: 40 }, { name: "POP" }],
 *   records: [{ attributes: { NAME: "Bern", POP: 134290 } }],
 * });
 * ```
 */
export function writeDbf(table: TableInput, options: WriteDbfOptions = {}): WrittenDbf {
  const date = dateBytes(options.date ?? new Date().toISOString().slice(0, 10));
  const file = reporter(options, "dbf", 0);
  const inputs = [...table.records];
  let rows = inputs.map(({ attributes = {} }) => attributes);
  let fields = fieldsFor(table.fields, rows, file);
  if (fields.length === 0) {
    // Programs do not read a table without a field. GDAL adds the same one.
    file.report(
      "addedField",
      "There are no attributes. The field FID is added, with numbers from 0",
    );
    rows = inputs.map((_, FID) => ({ FID }));
    fields = fieldsFor([{ name: "FID", type: "N", width: 11 }], rows, file);
  }
  const { names, renamed } = namesInFile(
    fields.map(({ name }) => name),
    file,
  );
  const headerBytes = 32 + 32 * fields.length + 1;
  const rowBytes = fields.reduce((sum, { width }) => sum + width, 1);
  if (headerBytes > MAX_16_BITS || rowBytes > MAX_16_BITS) {
    file.fail("tooLarge", `${fields.length} fields with ${rowBytes} bytes are too many`);
  }
  const size = headerBytes + rowBytes * rows.length + 1;
  checkSize(size, file);

  const bytes = new Uint8Array(size).fill(SPACE, headerBytes);
  const view = new DataView(bytes.buffer);
  bytes.set([3, ...date]);
  view.setUint32(4, rows.length, true);
  view.setUint16(8, headerBytes, true);
  view.setUint16(10, rowBytes, true);
  for (const [i, { type, width, decimals }] of fields.entries()) {
    const at = 32 + 32 * i;
    bytes.set(encodeText(names[i] ?? ""), at);
    bytes.set(encodeText(type), at + 11);
    bytes[at + 16] = width;
    bytes[at + 17] = decimals;
  }
  bytes[headerBytes - 1] = END_OF_FIELDS;
  for (const [i, row] of rows.entries()) {
    const start = headerBytes + rowBytes * i;
    const to = reporter(options, "dbf", start, i + 1);
    if (inputs[i]?.deleted === true) {
      bytes[start] = DELETED;
    }
    let at = start + 1;
    for (const field of fields) {
      const value = attempt(options, () => formatValue(field, valueIn(row, field.name), to));
      if (value !== undefined) {
        bytes.set(value.bytes, value.isRight ? at + field.width - value.bytes.length : at);
      }
      at += field.width;
    }
  }
  bytes[size - 1] = END_OF_FILE;
  return { dbf: bytes, cpg: encodeText("UTF-8"), renamed };
}
