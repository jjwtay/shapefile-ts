import type { Signal } from "../open-types.js";
import type { Box } from "../types.js";
import { viewOf } from "./bytes.js";
import { readPieces, type Requests } from "./pieces.js";
import type { Read } from "./range.js";

/*
 * The format has no published specification. What is here follows sbnsearch.c of
 * Shapelib, by Even Rouault, and files of ArcGIS. All numbers are big-endian.
 */

const HEADER_BYTES = 108;
const SIGNATURES = [0x0000_270a, 0x0000_270d];
const VERSION = -400;
const NODE_BYTES = 8;
const BIN_HEADER_BYTES = 8;
const SHAPE_BYTES = 8;
/** A node with more shapes than this has several bins, one after the other. */
const SHAPES_IN_BIN = 100;
/** Boxes in the index are in steps, of which the whole file has this many each way. */
const STEPS = 255;
/** Keeps a box that is just at a step from being rounded away from it. */
const MARGIN = 0.005;

/** A node of the tree: which shapes belong to it, and to none below. */
interface Node {
  readonly firstBin: number;
  readonly count: number;
  readonly offset: number;
}

/** The nodes of an index, without their shapes. */
interface Tree {
  readonly box: Box;
  readonly depth: number;
  readonly nodes: readonly Node[];
}

const EMPTY: Tree = { box: [0, 0, 0, 0], depth: 0, nodes: [] };

const bytesOfNode = (count: number): number =>
  SHAPE_BYTES * count + BIN_HEADER_BYTES * Math.ceil(count / SHAPES_IN_BIN);

/** Reads the nodes, or nothing when the index does not fit a file with `count` records. */
async function readTree(
  read: Read,
  count: number,
  signal: Signal | null,
): Promise<Tree | undefined> {
  const header = viewOf(await read(0, HEADER_BYTES, signal));
  if (
    header.byteLength < HEADER_BYTES ||
    !SIGNATURES.includes(header.getInt32(0)) ||
    header.getInt32(4) !== VERSION ||
    header.getInt32(28) !== count
  ) {
    return undefined;
  }
  if (count === 0) {
    return EMPTY;
  }
  let depth = 2;
  while (depth < 24 && count > (2 ** depth - 1) * 8) {
    depth += 1;
  }
  const size = header.getInt32(104) * 2;
  if (size <= 0 || size % NODE_BYTES !== 0 || size / NODE_BYTES >= 2 ** depth) {
    return undefined;
  }
  const view = viewOf(await read(HEADER_BYTES, size, signal));
  if (view.byteLength < size) {
    return undefined;
  }
  const found = Array.from({ length: size / NODE_BYTES }, (_, id) => ({
    id,
    firstBin: view.getInt32(NODE_BYTES * id),
    count: view.getInt32(NODE_BYTES * id + 4),
  }));
  // The bins follow each other, so their sizes tell where each is.
  let bin = 2;
  let offset = HEADER_BYTES + size;
  let total = 0;
  const nodes: Node[] = found.map(() => ({ firstBin: 0, count: 0, offset: 0 }));
  const used = found.filter((node) => node.count !== 0);
  for (const node of used.toSorted((a, b) => a.firstBin - b.firstBin)) {
    total += node.count;
    if (node.count < 0 || node.firstBin !== bin || total > count) {
      return undefined;
    }
    nodes[node.id] = { firstBin: bin, count: node.count, offset };
    bin += Math.ceil(node.count / SHAPES_IN_BIN);
    offset += bytesOfNode(node.count);
  }
  const at = (i: number): number => header.getFloat64(32 + 8 * i);
  return total === count ? { box: [at(0), at(1), at(2), at(3)], depth, nodes } : undefined;
}

/** From where to where a search goes, in steps. Nothing when it is beside all shapes. */
function stepsOf(
  low: number,
  high: number,
  min: number,
  max: number,
): readonly [number, number] | undefined {
  if (high < min || low > max) {
    return undefined;
  }
  if (max === min) {
    return [0, STEPS];
  }
  const scale = STEPS / (max - min);
  return [
    Math.max(0, Math.floor((low - min) * scale - MARGIN)),
    Math.min(STEPS, Math.ceil((high - min) * scale + MARGIN)),
  ];
}

type Steps = readonly [west: number, south: number, east: number, north: number];

/** Whether two spans have more than an end in common, or one of them is a single step. */
function overlap(a: number, b: number, c: number, d: number): boolean {
  return (a < d && b > c) || ((a === b || c === d) && a <= d && b >= c);
}

/** The nodes that can have shapes in the box. The halves are split at x, then at y, and so on. */
function nodesIn({ nodes, depth }: Tree, [west, south, east, north]: Steps): Node[] {
  const found: Node[] = [];
  const visit = (id: number, level: number, [w, s, e, n]: Steps): void => {
    const node = nodes[id];
    if (node !== undefined && node.count > 0) {
      found.push(node);
    }
    if (level + 1 >= depth || 2 * id + 1 >= nodes.length) {
      return;
    }
    const isX = level % 2 === 0;
    const middle = 1 + Math.floor((isX ? w + e : s + n) / 2);
    if ((isX ? east : north) >= middle) {
      visit(2 * id + 1, level + 1, isX ? [middle, s, e, n] : [w, middle, e, n]);
    }
    if ((isX ? west : south) < middle) {
      visit(2 * id + 2, level + 1, isX ? [w, s, middle - 1, n] : [w, s, e, middle - 1]);
    }
  };
  visit(0, 0, [0, 0, STEPS, STEPS]);
  return found.toSorted((a, b) => a.offset - b.offset);
}

/** Adds the numbers of the shapes of a node that are in the box. False when it is not right. */
function addShapes(
  view: DataView,
  node: Node,
  [west, south, east, north]: Steps,
  count: number,
  numbers: number[],
): boolean {
  if (view.byteLength < bytesOfNode(node.count)) {
    return false;
  }
  let at = 0;
  for (let i = 0; i < node.count; i += 1) {
    if (i % SHAPES_IN_BIN === 0) {
      const inBin = Math.min(SHAPES_IN_BIN, node.count - i);
      if (
        view.getInt32(at) !== node.firstBin + i / SHAPES_IN_BIN ||
        view.getInt32(at + 4) * 2 !== inBin * SHAPE_BYTES
      ) {
        return false;
      }
      at += BIN_HEADER_BYTES;
    }
    const number = view.getInt32(at + 4);
    if (number < 1 || number > count) {
      return false;
    }
    if (
      overlap(west, east, view.getUint8(at), view.getUint8(at + 2)) &&
      overlap(south, north, view.getUint8(at + 1), view.getUint8(at + 3))
    ) {
      numbers.push(number);
    }
    at += SHAPE_BYTES;
  }
  return true;
}

/** Finds the records that can be in a box. Nothing when the index does not fit. */
export type SearchIndex = (
  box: Box,
  count: number,
  signal: Signal | null,
) => Promise<number[] | undefined>;

/**
 * Finds the records that can be in a box, with an `.sbn`: the index of ArcGIS, a tree
 * in which each node has the boxes of its shapes in steps of 1/255 of the whole. The
 * `.sbx` says where its parts are, and is not needed.
 */
export function sbnSearch(read: Read, requests: Requests): SearchIndex {
  let tree: Tree | undefined;
  return async (box, count, signal) => {
    tree ??= await readTree(read, count, signal);
    if (tree === undefined) {
      return undefined;
    }
    const x = stepsOf(box[0], box[2], tree.box[0], tree.box[2]);
    const y = stepsOf(box[1], box[3], tree.box[1], tree.box[3]);
    if (count === 0 || x === undefined || y === undefined) {
      return [];
    }
    const steps: Steps = [x[0], y[0], x[1], y[1]];
    const nodes = nodesIn(tree, steps);
    const pieces = nodes.map((node) => ({ offset: node.offset, length: bytesOfNode(node.count) }));
    const numbers: number[] = [];
    let i = 0;
    for await (const group of readPieces(read, pieces, signal, requests)) {
      for (const bytes of group) {
        const node = nodes[i];
        i += 1;
        if (node === undefined || !addShapes(viewOf(bytes), node, steps, count, numbers)) {
          return undefined;
        }
      }
    }
    return [...new Set(numbers)].toSorted((a, b) => a - b);
  };
}
