import type { Signal } from "../open-types.js";
import type { Read } from "./range.js";

/** A part of a file. */
export interface Piece {
  readonly offset: number;
  readonly length: number;
}

/** Pieces with fewer bytes between them than this are read with one request. */
const GAP = 16_384;
/** A request is not made larger than this by joining. */
const MAX_JOINED = 1_048_576;
/** How many requests are made at the same time. */
const AT_ONCE = 4;

interface Group {
  readonly offset: number;
  end: number;
  readonly pieces: Piece[];
}

/** Joins pieces that follow each other closely. */
function groupsOf(pieces: readonly Piece[]): Group[] {
  const groups: Group[] = [];
  for (const piece of pieces) {
    const last = groups.at(-1);
    const end = piece.offset + piece.length;
    if (
      last !== undefined &&
      piece.offset >= last.end &&
      piece.offset - last.end < GAP &&
      end - last.offset <= MAX_JOINED
    ) {
      last.end = end;
      last.pieces.push(piece);
    } else {
      groups.push({ offset: piece.offset, end, pieces: [piece] });
    }
  }
  return groups;
}

/**
 * Reads pieces of a file, in their order, with few requests. Gives lists of them,
 * as they come. A piece is shorter than it should be where the file ends.
 */
export async function* readPieces(
  read: Read,
  pieces: readonly Piece[],
  signal: Signal | null,
): AsyncGenerator<Uint8Array[]> {
  const groups = groupsOf(pieces);
  const ahead: Promise<Uint8Array>[] = [];
  let next = 0;
  for (const { offset, pieces: joined } of groups) {
    for (; next < groups.length && ahead.length < AT_ONCE; next += 1) {
      const group = groups[next];
      if (group !== undefined) {
        const reading = read(group.offset, group.end - group.offset, signal);
        // When the iteration ends early, nobody else waits for it.
        reading.catch(() => undefined);
        ahead.push(reading);
      }
    }
    const bytes = await ahead.shift();
    if (bytes === undefined) {
      return;
    }
    yield joined.map((piece) => {
      const start = piece.offset - offset;
      return bytes.subarray(start, start + piece.length);
    });
  }
}
