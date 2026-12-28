import type { Attributes, Dbf, DbfRecord, ReadDbfOptions } from "../dbf-types.js";
import { bytesOf, viewOf } from "./bytes.js";
import { chooseDecoder } from "./choose-decoder.js";
import { readFields, readLayout } from "./dbf-header.js";
import { valueReader } from "./dbf-value.js";
import { attempt, reporter } from "./reporter.js";

const DELETED = 0x2a;

/** A `.dbf`, with what is needed to put it together with the shapes. */
export interface Table {
  readonly dbf: Dbf;
  /** How many rows there are, with those that are deleted. */
  readonly rowCount: number;
  /** The names of the fields that are read. */
  readonly names: readonly string[];
}

/** Reads the rows, and how many there are with the deleted ones. */
export function readTable(data: Uint8Array | ArrayBufferLike, options: ReadDbfOptions): Table {
  const bytes = bytesOf(data);
  const file = reporter(options, "dbf", 0);
  const layout = readLayout(viewOf(bytes), file);
  const { rowCount: stated, headerBytes, rowBytes } = layout;
  const present = Math.floor((bytes.length - headerBytes) / rowBytes);
  const rowCount = Math.min(stated, present);
  const decoder = chooseDecoder(bytes, layout, rowCount, options, file);
  const fields = readFields(bytes, layout, decoder, file);
  const readers = fields
    .filter(({ isRead }) => isRead)
    .map((field) => [field.name, valueReader(field, decoder, options)] as const);

  const records: DbfRecord[] = [];
  for (let row = 0; row < rowCount; row += 1) {
    const at = headerBytes + row * rowBytes;
    const number = row + 1;
    const isDeleted = bytes[at] === DELETED;
    if (!isDeleted || options.deleted === "mark") {
      const to = reporter(options, "dbf", at, number);
      const attributes: Attributes = Object.fromEntries(
        readers.map(([name, read]) => [name, read(bytes, at, to)]),
      );
      records.push(isDeleted ? { number, deleted: true, attributes } : { number, attributes });
    }
  }
  if (present < stated) {
    const { fail } = reporter(options, "dbf", headerBytes + present * rowBytes, present + 1);
    attempt(options, () => fail("cutOff", `the file is cut off: it should have ${stated} rows`));
  } else if (present > stated) {
    file.report("wrongLength", `The header states ${stated} rows, and there are ${present}`);
  }
  return {
    dbf: {
      fields: fields.map(({ name, type, width, decimals }) => ({ name, type, width, decimals })),
      encoding: decoder.encoding,
      records,
    },
    rowCount,
    names: readers.map(([name]) => name),
  };
}

/**
 * Reads a `.dbf`: the attributes of a shapefile, or a table without shapes.
 *
 * Text is read in the encoding that the `.cpg` or the header names. Empty
 * values are `null`.
 *
 * @param data - The content of the file.
 * @param options - The content of the `.cpg`, and what happens to large
 * integers and deleted rows.
 * @returns The fields, and every row that is not deleted.
 * @throws A {@link ShapefileError} when it is not a `.dbf`, and, unless `errors`
 * is `"report"`, when it is cut off, or has an integer that a `number` would
 * change.
 *
 * @example
 * ```ts
 * import { readDbf } from "@shapefile-ts/parser/dbf";
 *
 * const { fields, records } = readDbf(await file.arrayBuffer(), { cpg: "UTF-8" });
 * records[0]?.attributes; // { NAME: "Zürich", AREA: 87.88, FOUNDED: null }
 * ```
 */
export function readDbf(data: Uint8Array | ArrayBufferLike, options: ReadDbfOptions = {}): Dbf {
  return readTable(data, options).dbf;
}
