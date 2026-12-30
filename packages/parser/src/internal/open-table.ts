import type { AttributeOptions, Attributes, DbfField, DbfRecord } from "../dbf-types.js";
import type { OpenShapefileOptions, RangeSource, Signal } from "../open-types.js";
import { viewOf } from "./bytes.js";
import { alphabetDecoder, guessingDecoder, namedDecoder } from "./choose-decoder.js";
import { type PlacedField, readFields, readLayout } from "./dbf-header.js";
import { readPieces, type Requests } from "./pieces.js";
import { rangeOf } from "./range.js";
import { blockOf } from "./dbf-value.js";
import { memoReader } from "./memo.js";
import { checkMemos, fieldOf, isMemo, rowReader } from "./read-dbf.js";
import { attempt, reporter } from "./reporter.js";

/**
 * Where the part ends that is read at first, when nothing names the encoding. An
 * application can have loaded this much already, so it is counted from the start of the file.
 */
const START_BYTES = 65_536;

/** The rows of a `.dbf` that is read in parts. */
export interface OpenTable {
  readonly count: number;
  readonly fields: readonly DbfField[];
  readonly encoding: string | undefined;
  /** The attributes of a record that has no row. */
  readonly empty: Attributes;
  /** The rows with these numbers, in their order. Nothing for one that is deleted. */
  readonly rows: (
    numbers: readonly number[],
    signal: Signal | null,
  ) => AsyncGenerator<DbfRecord | undefined>;
}

/** The fields that are asked for. */
function chosen(
  fields: readonly PlacedField[],
  names: readonly string[] | undefined,
): readonly PlacedField[] {
  const unknown = names?.find((name) => !fields.some((field) => field.name === name));
  if (unknown !== undefined) {
    throw new TypeError(`The .dbf has no field ${unknown}`);
  }
  return names === undefined ? fields : fields.filter(({ name }) => names.includes(name));
}

/**
 * Opens a `.dbf`. Reads only its header, and the first rows with it when they are
 * needed to guess the encoding.
 */
export async function openTable(
  sources: { readonly dbf: RangeSource; readonly dbt?: RangeSource; readonly fpt?: RangeSource },
  cpg: Uint8Array | undefined,
  options: OpenShapefileOptions & AttributeOptions,
  requests: Requests,
): Promise<OpenTable> {
  const read = rangeOf(sources.dbf);
  const file = reporter(options, "dbf", 0);
  const start = await read(0, 32, null);
  const headerBytes = start.length < 32 ? 0 : viewOf(start).getUint16(8, true);
  const named = attempt(options, () =>
    namedDecoder({ ...options, ...(cpg !== undefined && { cpg }) }, start[29] ?? 0, file),
  );
  const first =
    headerBytes > 32 ? await read(0, named === undefined ? START_BYTES : headerBytes, null) : start;
  const header = first.subarray(0, headerBytes);
  const layout = readLayout(viewOf(header), file);
  const { rowCount: count, rowBytes } = layout;
  // The names of the fields are read with it too, so it cannot be chosen later.
  const decided = named ?? alphabetDecoder(first, layout, file);
  const decoder =
    decided ??
    guessingDecoder(() =>
      file.report(
        "guessedEncoding",
        "Nothing says which encoding the text has. Each value is read as utf-8 or windows-1252",
      ),
    );
  const fields = chosen(readFields(header, layout, decoder, file), options.fields);
  const used = fields.filter(({ isRead }) => isRead);
  const memoFields = used.filter(isMemo);
  const memoSource = sources.fpt ?? sources.dbt;
  const readMemos =
    memoSource === undefined || memoFields.length === 0
      ? undefined
      : memoReader(rangeOf(memoSource), sources.fpt === undefined ? "dbt" : "fpt", layout.version);
  checkMemos(used, memoSource !== undefined, file);
  const readWithoutMemos = rowReader(used, decoder, options);
  /** How rows are read, once the memos that they need are there. */
  const rowReaderFor = async (rows: readonly Uint8Array[], signal: Signal | null) => {
    if (readMemos === undefined) {
      return readWithoutMemos;
    }
    const blocks = rows
      .filter((bytes) => bytes.length === rowBytes)
      .flatMap((bytes) => memoFields.map((field) => blockOf(field, bytes, 0)));
    const known = blocks.filter((block) => block !== undefined).filter((block) => block > 0);
    return rowReader(used, decoder, options, await readMemos(known, signal));
  };
  const empty: Attributes = Object.fromEntries(used.map(({ name }) => [name, null]));
  return {
    count,
    fields: fields.map(fieldOf),
    encoding: decided?.encoding,
    empty,
    async *rows(numbers, signal) {
      const pieces = numbers.map((number) => ({
        offset: headerBytes + (number - 1) * rowBytes,
        length: rowBytes,
      }));
      let i = 0;
      for await (const group of readPieces(read, pieces, signal, requests)) {
        const readRow = await rowReaderFor(group, signal);
        for (const bytes of group) {
          const number = numbers[i] ?? 0;
          const offset = pieces[i]?.offset ?? 0;
          i += 1;
          if (bytes.length === rowBytes) {
            yield readRow(bytes, 0, number);
          } else {
            const { fail } = reporter(options, "dbf", offset, number);
            attempt(options, () => fail("cutOff", "the file is cut off"));
            yield { number, attributes: empty };
          }
        }
      }
    },
  };
}
