/** Builds the index files `.shx` and `.qix`, also ones that are wrong. */

/** The `.shx` of a `.shp` whose records are right. */
export function shxOf(shp: Uint8Array): Uint8Array {
  const from = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  const entries: [number, number][] = [];
  for (let at = 100; at < shp.length; at += 8 + from.getInt32(at + 4) * 2) {
    entries.push([at / 2, from.getInt32(at + 4)]);
  }
  const bytes = new Uint8Array(100 + 8 * entries.length);
  bytes.set(shp.subarray(0, 100));
  const view = new DataView(bytes.buffer);
  view.setInt32(24, bytes.length / 2);
  entries.forEach(([offset, length], i) => {
    view.setInt32(100 + 8 * i, offset);
    view.setInt32(104 + 8 * i, length);
  });
  return bytes;
}

/** A node of a quadtree. */
export interface Node {
  readonly box: readonly [number, number, number, number];
  /** The numbers of the records, from 0 as the file has them. */
  readonly ids?: readonly number[];
  readonly children?: readonly Node[];
}

const sizeOf = ({ ids = [], children = [] }: Node): number =>
  44 + 4 * ids.length + children.reduce((sum, child) => sum + sizeOf(child), 0);

/** A `.qix` for `count` records, in either order of the bytes. */
export function qix(count: number, root: Node, isLittle = true): Uint8Array {
  const bytes = new Uint8Array(16 + sizeOf(root));
  const view = new DataView(bytes.buffer);
  bytes.set([0x53, 0x51, 0x54, isLittle ? 1 : 2, 1]);
  view.setInt32(8, count, isLittle);
  view.setInt32(12, 3, isLittle);
  let at = 16;
  const write = (node: Node): void => {
    const { box, ids = [], children = [] } = node;
    view.setInt32(at, sizeOf(node) - 44 - 4 * ids.length, isLittle);
    box.forEach((value, i) => view.setFloat64(at + 4 + 8 * i, value, isLittle));
    view.setInt32(at + 36, ids.length, isLittle);
    ids.forEach((id, i) => view.setInt32(at + 40 + 4 * i, id, isLittle));
    view.setInt32(at + 40 + 4 * ids.length, children.length, isLittle);
    at += 44 + 4 * ids.length;
    children.forEach(write);
  };
  write(root);
  return bytes;
}
