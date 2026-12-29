import type { ErrorOptions } from "../report-types.js";
import type { Signal } from "../open-types.js";
import { viewOf } from "./bytes.js";
import { HEADER_BYTES } from "./header.js";
import { type Piece, readPieces, type Requests } from "./pieces.js";
import type { Read } from "./range.js";
import { reporter } from "./reporter.js";
import { walkShp } from "./walk-shp.js";

const ENTRY_BYTES = 8;
const FILE_CODE = 9994;

/** Where the records of a `.shp` are. */
export interface RecordIndex {
  readonly count: number;
  /** Whether it comes from the `.shp` itself, and not from a `.shx` that can be wrong. */
  readonly isSure: boolean;
  /** Where the records with these numbers are. Nothing for one that is not in the file. */
  readonly find: (
    numbers: readonly number[],
    signal: Signal | null,
  ) => Promise<readonly (Piece | undefined)[]>;
}

/** What is needed to make an index. */
export interface IndexSource {
  readonly shp: Read;
  readonly shx: Read | undefined;
  /** The length of the `.shp` that its header states. */
  readonly statedBytes: number;
  readonly options: ErrorOptions;
  readonly requests: Requests;
}

/** Reads entries of a `.shx`. Nothing for one that cannot be right. */
function entriesOf(shx: Read, statedBytes: number, requests: Requests): RecordIndex["find"] {
  return async (numbers, signal) => {
    const pieces = numbers.map((number) => ({
      offset: HEADER_BYTES + ENTRY_BYTES * (number - 1),
      length: ENTRY_BYTES,
    }));
    const found: (Piece | undefined)[] = [];
    for await (const group of readPieces(shx, pieces, signal, requests)) {
      for (const bytes of group) {
        if (bytes.length < ENTRY_BYTES) {
          found.push(undefined);
        } else {
          const view = viewOf(bytes);
          // Both count words of 16 bits. The record's own header comes before its content.
          const offset = view.getUint32(0) * 2;
          const length = view.getUint32(4) * 2 + ENTRY_BYTES;
          found.push(
            offset >= HEADER_BYTES && offset + length <= statedBytes
              ? { offset, length }
              : undefined,
          );
        }
      }
    }
    return found;
  };
}

/** Makes the index from the `.shp`. */
export async function walkedIndex(
  { shp, statedBytes }: IndexSource,
  signal: Signal | null,
): Promise<RecordIndex> {
  const records = await walkShp(shp, statedBytes, signal);
  return {
    count: records.length,
    isSure: true,
    find: async (numbers) => numbers.map((number) => records[number - 1]),
  };
}

/** Uses the `.shx` when its last record ends where the `.shp` does, and else the `.shp`. */
export async function openIndex(source: IndexSource): Promise<RecordIndex> {
  const { shx, statedBytes, options, requests } = source;
  const { report } = reporter(options, "shx", 0);
  if (shx === undefined) {
    report("missingIndex", "There is no .shx. Where the records are is found from the .shp");
    return walkedIndex(source, null);
  }
  const header = viewOf(await shx(0, HEADER_BYTES, null));
  if (header.byteLength === HEADER_BYTES && header.getInt32(0) === FILE_CODE) {
    const count = Math.floor((header.getInt32(24) * 2 - HEADER_BYTES) / ENTRY_BYTES);
    const find = entriesOf(shx, statedBytes, requests);
    const [last] = count > 0 ? await find([count], null) : [];
    const end = last === undefined ? HEADER_BYTES : last.offset + last.length;
    if (count >= 0 && end === statedBytes) {
      return { count, isSure: false, find };
    }
  }
  report("wrongIndex", "The .shx does not fit the .shp. It is made again");
  return walkedIndex(source, null);
}
