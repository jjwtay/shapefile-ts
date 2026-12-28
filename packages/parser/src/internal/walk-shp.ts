import type { Signal } from "../open-types.js";
import { HEADER_BYTES } from "./header.js";
import type { Piece } from "./pieces.js";
import type { Read } from "./range.js";
import { typeOfCode } from "./shape-types.js";
import { windowOf } from "./window.js";

const RECORD_HEADER_BYTES = 8;

/**
 * Finds every record of a `.shp` by going from one to the next, as `readShp` does.
 * Large records are skipped without reading them.
 */
export async function walkShp(
  read: Read,
  statedBytes: number,
  signal: Signal | null,
): Promise<Piece[]> {
  const take = windowOf(read, signal);
  const records: Piece[] = [];
  let at = HEADER_BYTES;
  for (;;) {
    const view = await take(at, RECORD_HEADER_BYTES + 4);
    if (view === undefined) {
      return records;
    }
    const number = view.getInt32(0);
    const size = view.getInt32(4) * 2;
    const isPadding = number === 0 && size === 0;
    const isRecord =
      size >= 4 &&
      (at < statedBytes ||
        (number === records.length + 1 && typeOfCode(view.getInt32(8, true)) !== undefined));
    if (isPadding || !isRecord) {
      return records;
    }
    records.push({ offset: at, length: RECORD_HEADER_BYTES + size });
    at += RECORD_HEADER_BYTES + size;
  }
}
