import type { Signal } from "../open-types.js";
import type { Box } from "../types.js";
import { touches } from "./bounds.js";
import type { Read } from "./range.js";
import { windowOf } from "./window.js";

const HEADER_BYTES = 16;
/** A node before its records: the bytes of its children, its box, and how many records it has. */
const NODE_BYTES = 40;
/** "SQT" */
const SIGNATURE = 0x53_51_54;
const BIG_ENDIAN = 2;

/**
 * Finds the records that can be in a box, with a `.qix`: the quadtree of MapServer
 * and GDAL. Each node is followed by its children, so the tree is read from start
 * to end, and what is under a node outside the box is skipped.
 *
 * @returns Their numbers in the order of the file, or nothing when the index does
 * not fit a file with `count` records.
 */
export async function searchTree(
  read: Read,
  box: Box,
  count: number,
  signal: Signal | null,
): Promise<number[] | undefined> {
  const take = windowOf(read, signal);
  const header = await take(0, HEADER_BYTES);
  if (header === undefined || header.getUint32(0) >>> 8 !== SIGNATURE) {
    return undefined;
  }
  const isLittle = header.getUint8(3) !== BIG_ENDIAN;
  if (header.getInt32(8, isLittle) !== count) {
    return undefined;
  }
  const numbers = new Set<number>();
  let at = HEADER_BYTES;
  let end = Infinity;
  while (at < end) {
    const node = await take(at, NODE_BYTES);
    const below = node?.getInt32(0, isLittle) ?? -1;
    const size = node?.getInt32(36, isLittle) ?? -1;
    if (node === undefined || below < 0 || size < 0 || size > count) {
      return undefined;
    }
    const corner = (i: number): number => node.getFloat64(4 + 8 * i, isLittle);
    const next = at + NODE_BYTES + 4 * size + 4;
    if (end === Infinity) {
      end = next + below;
    }
    if (touches(box, [corner(0), corner(1), corner(2), corner(3)])) {
      const ids = await take(at + NODE_BYTES, 4 * size);
      for (let i = 0; i < size; i += 1) {
        const id = ids?.getInt32(4 * i, isLittle) ?? -1;
        if (id < 0 || id >= count) {
          return undefined;
        }
        numbers.add(id + 1);
      }
      at = next;
    } else {
      at = next + below;
    }
  }
  return [...numbers].toSorted((a, b) => a - b);
}
