import { describe, expect, expectTypeOf, it } from "vitest";

import { readShp, type Shape, type Shp } from "../src/index.js";
import { content, poly, shp } from "./support/build-shp.js";

const NO_DATA = -1e39;

/** The shape of the only record of a file. */
function only(code: number, record: Uint8Array): Shape | null | undefined {
  const { records } = readShp(shp(code, [record]));
  expect(records).toHaveLength(1);
  return records[0]?.shape;
}

const floats = (...values: number[]) => Float64Array.from(values);
const ints = (...values: number[]) => Uint32Array.from(values);

const pointZ = (...values: number[]) => content(["int", [11]], ["double", values]);

const twoPositions = (code: number) =>
  [
    ["int", [code]],
    ["double", [0, 1, 3, 4]],
    ["int", [2]],
    ["double", [0, 1, 3, 4]],
  ] as const;

const project = (x: number, y: number) => [x * 10, -y] as const;

describe("the header", () => {
  it("has the type and the box, x first", () => {
    expect(readShp(shp(5, [])).header).toEqual({ code: 5, type: "polygon", box: [1, 2, 3, 4] });
  });

  it("has the ranges of Z and M of a type that has them", () => {
    expect(readShp(shp(15, [])).header).toEqual({
      code: 15,
      type: "polygon",
      box: [1, 2, 3, 4],
      zRange: [5, 6],
      mRange: [7, 8],
    });
    expect(readShp(shp(21, [])).header).toEqual({
      code: 21,
      type: "point",
      box: [1, 2, 3, 4],
      mRange: [7, 8],
    });
  });
});

describe("points", () => {
  it("reads x and y", () => {
    expect(only(1, content(["int", [1]], ["double", [7.5, 46.9]]))).toEqual({
      type: "point",
      x: 7.5,
      y: 46.9,
    });
  });

  it("reads Z and M", () => {
    expect(only(11, pointZ(1, 2, 3, 4))).toEqual({ type: "point", x: 1, y: 2, z: 3, m: 4 });
    expect(only(11, pointZ(1, 2, 3))).toEqual({ type: "point", x: 1, y: 2, z: 3 });
    expect(only(11, pointZ(1, 2, 3, NO_DATA))).toEqual({ type: "point", x: 1, y: 2, z: 3 });
    expect(only(21, content(["int", [21]], ["double", [1, 2, 4]]))).toEqual({
      type: "point",
      x: 1,
      y: 2,
      m: 4,
    });
  });
});

describe("multipoints", () => {
  it("reads the positions one after the other", () => {
    expect(only(8, content(...twoPositions(8)))).toEqual({
      type: "multipoint",
      box: [0, 1, 3, 4],
      positions: floats(0, 1, 3, 4),
    });
  });

  it("reads Z, and M where there is one, with NaN for the values without data", () => {
    const z = ["double", [5, 6, 5, 6]] as const;
    expect(only(18, content(...twoPositions(18), z))).toEqual({
      type: "multipoint",
      box: [0, 1, 3, 4],
      positions: floats(0, 1, 3, 4),
      z: floats(5, 6),
    });
    expect(only(18, content(...twoPositions(18), z, ["double", [8, 8, NO_DATA, 8]]))).toMatchObject(
      {
        z: floats(5, 6),
        m: floats(Number.NaN, 8),
      },
    );
    expect(
      only(18, content(...twoPositions(18), z, ["double", [0, 0, NO_DATA, NO_DATA]])),
    ).not.toHaveProperty("m");
  });
});

describe("lines and polygons", () => {
  it("reads the parts as the index of the first position of each", () => {
    expect(
      only(
        3,
        poly(3, [
          [0, 0, 1, 1],
          [2, 2, 3, 3, 4, 4],
        ]),
      ),
    ).toEqual({
      type: "polyline",
      box: [0, 0, 0, 0],
      parts: ints(0, 2),
      positions: floats(0, 0, 1, 1, 2, 2, 3, 3, 4, 4),
    });
  });

  it("reads Z and M", () => {
    const ring = [0, 0, 0, 1, 1, 1, 0, 0];
    const record = poly(15, [ring], [["double", [1, 4, 1, 2, 3, 4, 5, 8, 5, 6, 7, 8]]]);
    expect(only(15, record)).toMatchObject({
      type: "polygon",
      z: floats(1, 2, 3, 4),
      m: floats(5, 6, 7, 8),
    });
    expect(only(25, poly(25, [ring], [["double", [5, 8, 5, 6, 7, 8]]]))).toMatchObject({
      m: floats(5, 6, 7, 8),
    });
    expect(only(25, poly(25, [ring]))).not.toHaveProperty("m");
  });
});

describe("multipatches", () => {
  it("reads the kind of each part", () => {
    const kinds = [0, 1, 2, 3, 4, 5];
    const record = content(
      ["int", [31]],
      ["double", [0, 0, 1, 1]],
      ["int", [6, 6, ...kinds, ...kinds]],
      ["double", [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]],
      ["double", [0, 5, 0, 1, 2, 3, 4, 5]],
    );
    expect(only(31, record)).toEqual({
      type: "multipatch",
      box: [0, 0, 1, 1],
      parts: ints(...kinds),
      kinds: ["triangleStrip", "triangleFan", "outerRing", "innerRing", "firstRing", "ring"],
      positions: floats(0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5),
      z: floats(0, 1, 2, 3, 4, 5),
    });
  });
});

describe("records", () => {
  it("are numbered by their place, and one with a null shape keeps its place", () => {
    const point = content(["int", [1]], ["double", [1, 2]]);
    const { records } = readShp(shp(1, [point, content(["int", [0]]), point]));
    expect(records.map(({ number, shape }) => [number, shape?.type])).toEqual([
      [1, "point"],
      [2, undefined],
      [3, "point"],
    ]);
    expect(records[1]?.shape).toBeNull();
  });

  it("are read from an ArrayBuffer, and from bytes that begin anywhere in one", () => {
    const file = shp(3, [poly(3, [[0, 0, 1, 1]])]);
    const moved = new Uint8Array(file.length + 3);
    moved.set(file, 3);
    const expected = readShp(file);
    expect(readShp(file.slice().buffer)).toEqual(expected);
    expect(readShp(moved.subarray(3))).toEqual(expected);
  });

  it("are read from a Buffer of Node.js, whose slice does not copy", () => {
    const file = shp(3, [poly(3, [[0, 0, 1, 1]])]);
    const buffer = Buffer.concat([Buffer.alloc(3), file]).subarray(3);
    const { records } = readShp(buffer);
    buffer.fill(0xff);
    expect(records).toEqual(readShp(file).records);
  });

  it("do not share memory with the file", () => {
    const file = shp(3, [poly(3, [[0, 0, 1, 1]])]);
    const { records } = readShp(file);
    file.fill(0xff);
    expect(records[0]?.shape).toMatchObject({ positions: floats(0, 0, 1, 1) });
  });
});

describe("project", () => {
  it("converts the positions and the box of each shape, and leaves Z", () => {
    const line = poly(13, [[1, 1, 2, 3]], [["double", [5, 6, 5, 6]]]);
    expect(readShp(shp(13, [line]), { project }).records[0]?.shape).toMatchObject({
      positions: floats(10, -1, 20, -3),
      box: [10, -3, 20, -1],
      z: floats(5, 6),
    });
    const point = content(["int", [1]], ["double", [1, 2]]);
    expect(readShp(shp(1, [point]), { project }).records[0]?.shape).toEqual({
      type: "point",
      x: 10,
      y: -2,
    });
  });
});

it("has types that the type of a shape tells apart", () => {
  expectTypeOf(readShp).returns.toEqualTypeOf<Shp>();
  expectTypeOf<Extract<Shape, { type: "point" }>["x"]>().toEqualTypeOf<number>();
  expectTypeOf<Extract<Shape, { type: "polygon" }>["parts"]>().toEqualTypeOf<Uint32Array>();
  expectTypeOf<Shape["type"]>().toEqualTypeOf<
    "point" | "multipoint" | "polyline" | "polygon" | "multipatch"
  >();
});
