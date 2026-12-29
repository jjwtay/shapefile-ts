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

/** The shapes of a `.shp` that is read in parts. */
export interface OpenShapes {
  readonly header: ShpHeader;
  readonly count: number;
  /** The shapes with these numbers, in their order. `null` for one that is not there. */
  readonly shapes: (
    numbers: readonly number[],
    project: Project | undefined,
    signal: Signal | null,
  ) => AsyncGenerator<Shape | null>;
  /** The numbers of the shapes whose box touches this one. */
  readonly within: (box: Box, signal: Signal | null) => Promise<readonly number[]>;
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

  /** The first `most` bytes of each record, with their place. Nothing for one that is not there. */
  return async function* read(
    numbers: readonly number[],
    most: number,
    signal: Signal | null,
  ): AsyncGenerator<{ readonly bytes: Uint8Array; readonly piece: Piece } | undefined> {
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
        length: Math.min(length, most),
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
    async *shapes(numbers, project, signal) {
      let i = 0;
      for await (const record of read(numbers, Infinity, signal)) {
        const number = numbers[i] ?? 0;
        i += 1;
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
    },
    async within(box, signal) {
      const numbers = await candidates(box, signal);
      const unknown = numbers.filter((number) => !(number in boxes));
      for (let from = 0; from < unknown.length; from += BATCH) {
        const batch = unknown.slice(from, from + BATCH);
        let i = 0;
        for await (const record of read(batch, BOUNDS_BYTES, signal)) {
          boxes[batch[i] ?? 0] = record && boundsOf(viewOf(record.bytes));
          i += 1;
        }
      }
      return numbers.filter((number) => {
        const bounds = boxes[number];
        return bounds !== undefined && touches(box, bounds);
      });
    },
  };
}
