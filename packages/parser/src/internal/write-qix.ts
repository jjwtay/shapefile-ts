import type { Box } from "../types.js";
import { boundsOf } from "./bounds.js";
import { bytesOf, viewOf } from "./bytes.js";
import { HEADER_BYTES, readHeader } from "./header.js";
import { reporter } from "./reporter.js";

/** The halves of a node have a bit of it in common, so that fewer shapes are in neither. */
const SPLIT = 0.55;
const MAX_DEPTH = 12;
const FILE_HEADER_BYTES = 16;
const NODE_BYTES = 44;

interface Node {
  box: Box;
  /** The records that fit in none of the children, from 0. */
  ids: number[];
  children: Node[];
}

const nodeOf = (box: Box): Node => ({ box, ids: [], children: [] });

function halvesOf([west, south, east, north]: Box): readonly [Box, Box] {
  if (east - west > north - south) {
    const part = (east - west) * SPLIT;
    return [
      [west, south, west + part, north],
      [east - part, south, east, north],
    ];
  }
  const part = (north - south) * SPLIT;
  return [
    [west, south, east, south + part],
    [west, north - part, east, north],
  ];
}

function isWithin(inner: Box, outer: Box): boolean {
  return (
    inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3]
  );
}

/** Puts a record into the smallest node that it fits in. */
function add(root: Node, id: number, box: Box, depth: number): void {
  let node = root;
  for (let level = depth; level > 1; level -= 1) {
    if (node.children.length === 0) {
      const quarters = halvesOf(node.box).flatMap(halvesOf);
      if (!quarters.some((quarter) => isWithin(box, quarter))) {
        break;
      }
      node.children = quarters.map(nodeOf);
    }
    const child = node.children.find((other) => isWithin(box, other.box));
    if (child === undefined) {
      break;
    }
    node = child;
  }
  node.ids.push(id);
}

/** Takes out nodes without records, in the order in which GDAL does. Whether nothing is left. */
function trim(node: Node): boolean {
  const { children } = node;
  for (let i = 0; i < children.length;) {
    const child = children[i];
    if (child !== undefined && trim(child)) {
      const last = children.pop();
      if (last !== undefined && i < children.length) {
        children[i] = last;
      }
    } else {
      i += 1;
    }
  }
  const [only] = children;
  if (children.length === 1 && only !== undefined && node.ids.length === 0) {
    Object.assign(node, only);
  }
  return node.children.length === 0 && node.ids.length === 0;
}

/** How many bytes a node has, with those below it. */
function sizeOf({ ids, children }: Node): number {
  return children.reduce((sum, child) => sum + sizeOf(child), NODE_BYTES + 4 * ids.length);
}

/** The boxes of the records, in their order. */
function boxesOf(shp: Uint8Array): (Box | undefined)[] {
  const view = viewOf(shp);
  const boxes: (Box | undefined)[] = [];
  for (let at = HEADER_BYTES; at + 12 <= shp.length;) {
    const size = view.getInt32(at + 4) * 2;
    if (size < 4) {
      break;
    }
    boxes.push(boundsOf(viewOf(shp.subarray(at, at + 8 + size))));
    at += 8 + size;
  }
  return boxes;
}

/**
 * Writes a `.qix`: the spatial index of MapServer and GDAL, with which
 * `openShapefile` finds the records in a box without looking at all of them.
 *
 * @param shp - The content of the `.shp`, such as `writeShp` gives it. The option
 * `qix` of `writeShapefile` does this too.
 * @returns The content of the `.qix`, the same as GDAL writes.
 * @throws A {@link ShapefileError} when it is not a `.shp`.
 *
 * @example
 * ```ts
 * import { writeQix } from "@shapefile-ts/parser";
 *
 * const qix = writeQix(await file.arrayBuffer());
 * ```
 */
export function writeQix(shp: Uint8Array | ArrayBufferLike): Uint8Array {
  const from = bytesOf(shp);
  const { header } = readHeader(viewOf(from), reporter({}, "shp", 0));
  const boxes = boxesOf(from);
  let depth = 0;
  while (2 ** depth * 4 < boxes.length) {
    depth += 1;
  }
  depth = Math.min(depth, MAX_DEPTH);
  const root = nodeOf(header.box);
  for (const [id, box] of boxes.entries()) {
    // One that is not a number touches no box, so nobody looks for it.
    if (box?.every((value) => !Number.isNaN(value)) === true) {
      add(root, id, box, depth);
    }
  }
  trim(root);

  const bytes = new Uint8Array(FILE_HEADER_BYTES + sizeOf(root));
  const view = new DataView(bytes.buffer);
  // "SQT", little-endian, version 1.
  bytes.set([0x53, 0x51, 0x54, 1, 1]);
  view.setInt32(8, boxes.length, true);
  view.setInt32(12, depth, true);
  let at = FILE_HEADER_BYTES;
  const write = (node: Node): void => {
    const { box, ids, children } = node;
    const own = NODE_BYTES + 4 * ids.length;
    view.setInt32(at, sizeOf(node) - own, true);
    box.forEach((value, i) => view.setFloat64(at + 4 + 8 * i, value, true));
    view.setInt32(at + 36, ids.length, true);
    ids.forEach((id, i) => view.setInt32(at + 40 + 4 * i, id, true));
    view.setInt32(at + own - 4, children.length, true);
    at += own;
    children.forEach(write);
  };
  write(root);
  return bytes;
}
