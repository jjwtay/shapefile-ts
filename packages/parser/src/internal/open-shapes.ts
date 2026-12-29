import type { RangeSource, ShapefileSources, Signal } from "../open-types.js";
import type { ErrorOptions } from "../report-types.js";
import type { Box, Project, Shape, ShpHeader } from "../types.js";
import { BOUNDS_BYTES, boundsOf, touches } from "./bounds.js";
import { viewOf } from "./bytes.js";
import { HEADER_BYTES, readHeader } from "./header.js";
import { type Piece, readPieces, type Requests } from "./pieces.js";
import { searchTree } from "./quadtree.js";
import { sbnSearch, type SearchIndex } from "./sbn.js";
import { rangeOf } from "./range.js";
import { type IndexSource, openIndex, type RecordIndex, walkedIndex } from "./record-index.js";
import { readShape } from "./read-shape.js";
import { attempt, reporter } from "./reporter.js";
import { typeOfCode } from "./shape-types.js";

const RECORD_HEADER_BYTES = 8;
/** How many records are looked up at a time. */
export const BATCH = 1024;

/**
 * Records of at most this many bytes are read whole when their box is looked at, if the
 * next one is near enough for the same request. Their bytes come with it anyway.
 */
const MOST_AHEAD = 65_536;

/** A record as it is in the file, with its place. */
interface RawRecord {
  readonly bytes: Uint8Array;
  readonly piece: Piece;
}

/** Shapes that were found, and those of them that were read on the way. */
export interface FoundShapes {
  readonly numbers: readonly number[];
  readonly read: ReadonlyMap<number, RawRecord>;
}

/** The shapes of a `.shp` that is read in parts. */
export interface OpenShapes {
  readonly header: ShpHeader;
  readonly count: number;
  /** The shapes with these numbers, in their order. `null` for one that is not there. */
  readonly shapes: (
    numbers: readonly number[],
    project: Project | undefined,
    signal: Signal | null,
    read?: FoundShapes["read"],
  ) => AsyncGenerator<Shape | null>;
  /**
   * The shapes whose box touches this one, in lists of about {@link BATCH}. With `only`, those
   * of them that are in it, in its order. Nothing is read of those that are left out.
   */
  readonly within: (
    box: Box,
    which: {
      readonly only: readonly number[] | undefined;
      readonly without: (number: number) => boolean;
    },
    signal: Signal | null,
  ) => AsyncGenerator<FoundShapes>;
}

/** Whether these are the first bytes of record `number`, and it is not longer than `length`. */
function isRecord(view: DataView, number: number, { length }: Piece): boolean {
  if (view.byteLength < RECORD_HEADER_BYTES + 4) {
    return true; // The file is cut off. That is not for the index to repair.
  }
  const size = view.getInt32(4) * 2;
  return (
    view.getInt32(0) === number &&
    size >= 4 &&
    RECORD_HEADER_BYTES + size <= length &&
    typeOfCode(view.getInt32(8, true)) !== undefined
  );
}

/** The records of a file, by their number. Makes the index again when it turns out to be wrong. */
function recordsOf(source: IndexSource, first: RecordIndex) {
  let index = first;
  let hasReported = false;
  // Each reading does it for itself, so that one that is stopped does not stop another.
  const walkAgain = async (signal: Signal | null): Promise<void> => {
    if (index.isSure) {
      return;
    }
    if (!hasReported) {
      hasReported = true;
      const { report } = reporter(source.options, "shx", 0);
      report("wrongIndex", "The .shx does not fit the .shp. It is made again");
    }
    index = await walkedIndex(source, signal);
  };

  /** The bytes of each record, or the first of them. Nothing for one that is not there. */
  return async function* read(
    numbers: readonly number[],
    bytesToRead: (length: number) => number,
    signal: Signal | null,
  ): AsyncGenerator<RawRecord | undefined> {
    let done = 0;
    while (done < numbers.length) {
      const { isSure, find } = index;
      const rest = numbers.slice(done);
      const found = await find(rest, signal);
      const missing = found.indexOf(undefined);
      if (missing === 0 && !isSure) {
        await walkAgain(signal);
        continue;
      }
      if (missing === 0) {
        done += 1;
        yield undefined;
        continue;
      }
      const pieces = found
        .slice(0, missing === -1 ? undefined : missing)
        .filter((piece) => piece !== undefined);
      let isWrong = false;
      let i = 0;
      const wanted = pieces.map(({ offset, length }) => ({
        offset,
        length: bytesToRead(length),
      }));
      for await (const group of readPieces(source.shp, wanted, signal, source.requests)) {
        for (const bytes of group) {
          const piece = pieces[i];
          if (piece === undefined || (!isSure && !isRecord(viewOf(bytes), rest[i] ?? 0, piece))) {
            isWrong = true;
            break;
          }
          i += 1;
          done += 1;
          yield { bytes, piece };
        }
        if (isWrong) {
          break;
        }
      }
      if (isWrong) {
        await walkAgain(signal);
      }
    }
  };
}

/** The indexes that tell which records are where, in the order in which they are tried. */
function searchesOf({ qix, sbn }: ShapefileSources, requests: Requests): Map<string, SearchIndex> {
  const searches = new Map<string, SearchIndex>();
  if (qix !== undefined) {
    const read = rangeOf(qix);
    searches.set("qix", (box, count, signal) => searchTree(read, box, count, signal));
  }
  if (sbn !== undefined) {
    searches.set("sbn", sbnSearch(rangeOf(sbn), requests));
  }
  return searches;
}

/** Opens a `.shp`, with its `.shx` and what tells which records are where. Reads only the headers when there is a `.shx`. */
export async function openShapes(
  sources: ShapefileSources & { readonly shp: RangeSource },
  options: ErrorOptions,
  requests: Requests,
): Promise<OpenShapes> {
  const shp = rangeOf(sources.shp);
  const file = reporter(options, "shp", 0);
  const { header, statedBytes } = readHeader(viewOf(await shp(0, HEADER_BYTES, null)), file);
  const shx = sources.shx === undefined ? undefined : rangeOf(sources.shx);
  const source = { shp, shx, statedBytes, options, requests };
  const index = await openIndex(source);
  const { count } = index;
  const read = recordsOf(source, index);
  const indexes = searchesOf(sources, requests);
  const mostAhead = Math.min(requests.maxGap, MOST_AHEAD);
  const bytesAhead = (length: number): number =>
    length <= mostAhead ? length : Math.min(length, BOUNDS_BYTES);

  /** The boxes of the records, as far as they were needed. */
  const boxes: (Box | undefined)[] = [];
  const candidates = async (box: Box, signal: Signal | null): Promise<readonly number[]> => {
    for (const [extension, search] of indexes) {
      const numbers = await search(box, count, signal);
      if (numbers !== undefined) {
        return numbers;
      }
      if (indexes.delete(extension)) {
        reporter(options, extension, 0).report(
          "wrongIndex",
          `The .${extension} does not fit the .shp, and is not used`,
        );
      }
    }
    return Array.from({ length: count }, (_, i) => i + 1);
  };

  return {
    header,
    count,
    async *shapes(numbers, project, signal, ahead = new Map()) {
      const others = numbers.filter((number) => !ahead.has(number));
      const reading = read(others, (length) => length, signal);
      try {
        for (const number of numbers) {
          const record = ahead.get(number) ?? (await reading.next()).value;
          if (record === undefined) {
            yield null;
            continue;
          }
          const { bytes, piece } = record;
          const to = reporter(options, "shp", piece.offset, number);
          const size = bytes.length < 8 ? Infinity : viewOf(bytes).getInt32(4) * 2;
          const end = RECORD_HEADER_BYTES + size;
          yield (
            attempt(options, () =>
              end > bytes.length
                ? to.fail("cutOff", "the file is cut off, or damaged")
                : readShape(bytes.subarray(RECORD_HEADER_BYTES, end), header.code, project, to),
            ) ?? null
          );
        }
      } finally {
        await reading.return(undefined);
      }
    },
    async *within(box, { only, without }, signal) {
      const near = await candidates(box, signal);
      const isNear = only === undefined ? undefined : new Set(near);
      const all = only?.filter((number) => isNear?.has(number)) ?? near;
      const asked = all.filter((number) => !without(number));
      const isIn = (number: number): boolean => {
        const bounds = boxes[number];
        return bounds !== undefined && touches(box, bounds);
      };
      let numbers: number[] = [];
      let ahead = new Map<number, RawRecord>();
      for (let from = 0; from < asked.length; from += BATCH) {
        const batch = asked.slice(from, from + BATCH);
        const unknown = [...new Set(batch)].filter((number) => !(number in boxes));
        let i = 0;
        for await (const record of read(unknown, bytesAhead, signal)) {
          const number = unknown[i] ?? 0;
          i += 1;
          boxes[number] = record && boundsOf(viewOf(record.bytes));
          if (record !== undefined && record.piece.length <= mostAhead && isIn(number)) {
            // A copy, since the bytes of the whole request would stay in memory with it.
            ahead.set(number, { ...record, bytes: record.bytes.slice() });
          }
        }
        numbers.push(...batch.filter(isIn));
        if (numbers.length >= BATCH) {
          yield { numbers, read: ahead };
          numbers = [];
          ahead = new Map();
        }
      }
      if (numbers.length > 0) {
        yield { numbers, read: ahead };
      }
    },
  };
}
