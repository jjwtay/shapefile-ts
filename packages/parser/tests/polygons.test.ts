import { describe, expect, it } from "vitest";

import { polygonsOf, readShp } from "../src/index.js";
import { poly, shp } from "./support/build-shp.js";

/** A square from `x`, `y`: clockwise, as the ring around a polygon. */
const outer = (x: number, y: number, size: number) =>
  [
    [x, y],
    [x, y + size],
    [x + size, y + size],
    [x + size, y],
    [x, y],
  ].flat();

/** The same the other way round, as a hole. */
const hole = (x: number, y: number, size: number) =>
  [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ].flat();

function polygons(
  rings: readonly (readonly number[])[],
  options?: Parameters<typeof polygonsOf>[1],
) {
  const shape = readShp(shp(5, [poly(5, rings)])).records[0]?.shape;
  if (shape?.type !== "polygon") {
    throw new Error("not a polygon");
  }
  return polygonsOf(shape, options);
}

describe("polygonsOf", () => {
  it("gives the rings of each polygon by their part, the outer one first", () => {
    expect(polygons([outer(0, 0, 9)])).toEqual([[0]]);
    expect(polygons([outer(0, 0, 9), hole(1, 1, 2), outer(20, 0, 9), hole(5, 5, 2)])).toEqual([
      [0, 1, 3],
      [2],
    ]);
  });

  it("finds the ring of a hole that comes first", () => {
    expect(polygons([hole(1, 1, 2), outer(0, 0, 9)])).toEqual([[1, 0]]);
  });

  it("puts a hole into the smallest ring around it: an island in a lake", () => {
    expect(
      polygons([outer(0, 0, 90), hole(10, 10, 50), outer(20, 20, 20), hole(25, 25, 5)]),
    ).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it("looks at the ring and not only at its box", () => {
    // An L around the hole's box, and the square that really has it.
    const corner = [0, 0, 0, 10, 2, 10, 2, 2, 10, 2, 10, 0, 0, 0];
    expect(polygons([corner, outer(2.5, 2.5, 20), hole(4, 4, 2)])).toEqual([[0], [1, 2]]);
  });

  it("takes a hole that touches its ring in a corner", () => {
    expect(polygons([outer(0, 0, 9), hole(0, 0, 2)])).toEqual([[0, 1]]);
  });

  it("reads a shape in which every ring winds the wrong way", () => {
    expect(polygons([hole(0, 0, 9), outer(1, 1, 2)])).toEqual([[0, 1]]);
    expect(polygons([hole(0, 0, 9), hole(20, 0, 9)])).toEqual([[0], [1]]);
  });

  it("takes a ring without an area as a hole of the ring around it", () => {
    const line = [1, 1, 2, 2, 3, 3, 1, 1];
    expect(polygons([outer(0, 0, 9), line])).toEqual([[0, 1]]);
    expect(polygons([outer(20, 0, 9), line])).toEqual([[0], [1]]);
  });

  it("makes a polygon of a hole that is in no ring", () => {
    expect(polygons([outer(0, 0, 9), hole(20, 0, 9)])).toEqual([[0], [1]]);
  });

  it("trusts the winding, as GDAL does: a ring in a ring that winds the same way is a polygon", () => {
    expect(polygons([outer(0, 0, 9), outer(1, 1, 2)])).toEqual([[0], [1]]);
  });

  it("goes only by which ring is in which with winding: ignore", () => {
    const options = { winding: "ignore" } as const;
    expect(polygons([outer(0, 0, 9), outer(1, 1, 2)], options)).toEqual([[0, 1]]);
    expect(
      polygons([outer(20, 20, 20), hole(0, 0, 90), hole(10, 10, 50), outer(25, 25, 5)], options),
    ).toEqual([
      [0, 3],
      [1, 2],
    ]);
  });

  it("is exact far from the origin", () => {
    expect(polygons([outer(5e6, 5e6, 0.01), hole(5e6 + 0.002, 5e6 + 0.002, 0.004)])).toEqual([
      [0, 1],
    ]);
  });
});
