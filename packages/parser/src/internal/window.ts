import type { Signal } from "../open-types.js";
import { viewOf } from "./bytes.js";
import type { Read } from "./range.js";

const WINDOW = 65_536;

/**
 * Reads a file from its start to its end in small steps, some of which can skip a
 * part, with larger requests. Gives nothing when the file ends before `length`.
 */
export function windowOf(read: Read, signal: Signal | null) {
  let start = 0;
  let bytes = new Uint8Array(0);
  return async (offset: number, length: number): Promise<DataView | undefined> => {
    if (offset < start || offset + length > start + bytes.length) {
      start = offset;
      bytes = new Uint8Array(await read(offset, Math.max(length, WINDOW), signal));
    }
    const at = offset - start;
    return at + length > bytes.length ? undefined : viewOf(bytes.subarray(at, at + length));
  };
}
