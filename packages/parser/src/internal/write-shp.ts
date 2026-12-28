import type { Box, PatchKind, Range } from "../types.js";
import type { ShapeInput, WriteShpOptions, WrittenShp } from "../write-types.js";
import { HEADER_BYTES } from "./header.js";
import { checkSize } from "./limits.js";
import { isNoData } from "./numbers.js";
import { type Prepared, prepareShape } from "./prepare-shape.js";
import { attempt, reporter } from "./reporter.js";
import { codeOfType } from "./shape-types.js";

const RECORD_HEADER_BYTES = 8;
/** What ArcGIS and GDAL write for a measure that is not there. */
const NO_DATA = -Number.MAX_VALUE;
const KIND_NUMBERS: Readonly<Record<PatchKind, number>> = {
  triangleStrip: 0,
  triangleFan: 1,
  outerRing: 2,
  innerRing: 3,
  firstRing: 4,
  ring: 5,
};

/** Which numbers the positions of a file have. */
interface Dimensions {
  readonly hasZ: boolean;
  readonly hasM: boolean;
}

/** Writes little-endian numbers one after the other. */
class Writer {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  at = 0;

  constructor(size: number) {
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
  }

  /** A length or offset of the format: big-endian, in words of 16 bits. */
  words(bytes: number): void {
    this.view.setInt32(this.at, bytes / 2);
    this.at += 4;
  }

  int(value: number): void {
    this.view.setInt32(this.at, value, true);
    this.at += 4;
  }

  doubles(values: Iterable<number>): void {
    for (const value of values) {
      this.view.setFloat64(this.at, value, true);
      this.at += 8;
    }
  }
}

/** The smallest and the largest of the numbers in lists, or 0 and 0. */
function rangeOf(lists: Iterable<Float64Array | undefined>): Range {
  let [min, max] = [Infinity, -Infinity];
  for (const list of lists) {
    for (const value of list ?? []) {
      if (!isNoData(value)) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
  }
  return min <= max ? [min, max] : [0, 0];
}

function boxAround(shapes: readonly (Prepared | null)[]): Box {
  const boxes = shapes.flatMap((shape) => (shape === null ? [] : [shape.box]));
  let [west, south, east, north] = boxes[0] ?? [0, 0, 0, 0];
  for (const [w, s, e, n] of boxes) {
    west = Math.min(west, w);
    south = Math.min(south, s);
    east = Math.max(east, e);
    north = Math.max(north, n);
  }
  return [west, south, east, north];
}

/** How many bytes the content of a record has. */
function sizeOf(shape: Prepared | null, { hasZ, hasM }: Dimensions): number {
  if (shape === null) {
    return 4;
  }
  const count = shape.positions.length / 2;
  const extra = (hasZ ? 1 : 0) + (hasM ? 1 : 0);
  if (shape.type === "point") {
    return 20 + 8 * extra;
  }
  const { parts, kinds } = shape;
  const partBytes = parts === undefined ? 0 : 4 + 4 * parts.length + (kinds ? 4 * kinds.length : 0);
  return 40 + partBytes + 16 * count + extra * (16 + 8 * count);
}

function* measuresOf(m: Float64Array | undefined, count: number): Generator<number> {
  for (let i = 0; i < count; i += 1) {
    const measure = m?.[i] ?? Number.NaN;
    yield isNoData(measure) ? NO_DATA : measure;
  }
}

function writeShape(to: Writer, shape: Prepared, code: number, { hasZ, hasM }: Dimensions): void {
  const { positions, parts, kinds, box, m } = shape;
  const count = positions.length / 2;
  const z = shape.z ?? new Float64Array(hasZ ? count : 0);
  to.int(code);
  if (shape.type === "point") {
    to.doubles(positions);
    to.doubles(hasZ ? z : []);
    to.doubles(measuresOf(m, hasM ? 1 : 0));
    return;
  }
  to.doubles(box);
  if (parts !== undefined) {
    to.int(parts.length);
  }
  to.int(count);
  parts?.forEach((start) => to.int(start));
  kinds?.forEach((kind) => to.int(KIND_NUMBERS[kind]));
  to.doubles(positions);
  if (hasZ) {
    to.doubles(rangeOf([z]));
    to.doubles(z);
  }
  if (hasM) {
    to.doubles(rangeOf([m]));
    to.doubles(measuresOf(m, count));
  }
}

/** The header, which is the same in both files but for the length. */
function writeHeader(to: Writer, code: number, box: Box, z: Range, m: Range): void {
  to.view.setInt32(0, 9994);
  to.view.setInt32(24, to.bytes.length / 2);
  to.at = 28;
  to.int(1000);
  to.int(code);
  to.doubles([...box, ...z, ...m]);
}

/**
 * Writes a `.shp` and its `.shx`.
 *
 * Boxes are worked out. Rings are closed, and wound as the specification says:
 * clockwise around a polygon, and the other way round its holes. The shapes
 * themselves are not changed.
 *
 * @param shapes - The shapes, all of one kind, or `null` for a record without one.
 * @param options - The kind, how to find the holes of polygons, and a function that
 * converts positions.
 * @returns The content of both files. When some shapes have Z or M, all of them get
 * it: 0 for Z, and "no data" for M.
 * @throws A {@link ShapefileError} for a file of more than 2 GB, and, unless
 * `errors` is `"report"`, for a shape that cannot be in the file.
 *
 * @example
 * ```ts
 * import { writeShp } from "@shapefile-ts/parser";
 *
 * const { shp, shx } = writeShp([{ type: "point", x: 7.45, y: 46.95 }, null]);
 * ```
 */
export function writeShp(
  shapes: Iterable<ShapeInput | null>,
  options: WriteShpOptions = {},
): WrittenShp {
  const inputs = [...shapes];
  const type = options.type ?? inputs.find((shape) => shape !== null)?.type ?? null;
  const prepared = inputs.map((shape, i): Prepared | null => {
    const to = reporter(options, "shp", 0, i + 1);
    return shape === null
      ? null
      : (attempt(options, () =>
          shape.type === type
            ? prepareShape(shape, options, to)
            : to.fail("otherType", `it is a ${shape.type} in a file of the type ${type}`),
        ) ?? null);
  });
  const hasZ =
    type === "multipatch" || prepared.some((shape) => shape !== null && shape.z !== undefined);
  const hasM = prepared.some((shape) => shape?.m?.some((measure) => !isNoData(measure)) === true);
  const dimensions = { hasZ, hasM };
  const code = codeOfType(type, hasZ, hasM);
  const size = prepared.reduce(
    (sum, shape) => sum + RECORD_HEADER_BYTES + sizeOf(shape, dimensions),
    HEADER_BYTES,
  );
  checkSize(size, reporter(options, "shp", 0));

  const box = boxAround(prepared);
  const zRange = rangeOf(prepared.map((shape) => shape?.z));
  const mRange = rangeOf(prepared.map((shape) => shape?.m));
  const lacksZ = hasZ && prepared.some((shape) => shape !== null && shape.z === undefined);
  const range: Range = lacksZ ? [Math.min(0, zRange[0]), Math.max(0, zRange[1])] : zRange;
  const shp = new Writer(size);
  const shx = new Writer(HEADER_BYTES + RECORD_HEADER_BYTES * prepared.length);
  writeHeader(shp, code, box, range, mRange);
  writeHeader(shx, code, box, range, mRange);
  for (const [i, shape] of prepared.entries()) {
    const content = sizeOf(shape, dimensions);
    shx.words(shp.at);
    shx.words(content);
    if (hasZ && shape !== null && shape.z === undefined) {
      const { report } = reporter(options, "shp", shp.at, i + 1);
      report("missingZ", "other shapes have Z, and it has not. It gets 0");
    }
    shp.view.setInt32(shp.at, i + 1);
    shp.at += 4;
    shp.words(content);
    if (shape === null) {
      shp.int(0);
    } else {
      writeShape(shp, shape, code, dimensions);
    }
  }
  return { shp: shp.bytes, shx: shx.bytes };
}
