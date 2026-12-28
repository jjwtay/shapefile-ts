import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  readShp,
  ShapefileError,
  type ShapefileReport,
  type ShapeInput,
  writeShp,
  type WriteShpOptions,
} from "../src/index.js";
import { shxOf } from "./support/build-index.js";

const directory = fileURLToPath(new URL("./fixtures/gdal/", import.meta.url));

/** Writes shapes, reads them again, and keeps the reasons of the reports. */
function again(shapes: readonly (ShapeInput | null)[], options: WriteShpOptions = {}) {
  const reasons: (string | number | undefined)[][] = [];
  const onReport = ({ reason, record }: ShapefileReport) => reasons.push([reason, record]);
  const { shp, shx } = writeShp(shapes, { ...options, onReport });
  expect(shx).toEqual(shxOf(shp));
  const { header, records } = readShp(shp, {
    onReport: ({ message }) => expect.unreachable(message),
  });
  return { header, shapes: records.map(({ shape }) => shape), reasons };
}

const line = (positions: readonly number[], parts: readonly number[] = [0]) => ({
  type: "polyline" as const,
  positions: Float64Array.from(positions),
  parts: Uint32Array.from(parts),
});
const polygon = (positions: readonly number[], parts: readonly number[] = [0]) => ({
  type: "polygon" as const,
  positions: Float64Array.from(positions),
  parts: Uint32Array.from(parts),
});
const CLOCKWISE = [0, 0, 0, 9, 9, 9, 9, 0, 0, 0];
const HOLE = [1, 1, 2, 1, 2, 2, 1, 1];

/** The positions of a list in the opposite order. */
const reversed = (list: readonly number[]) =>
  Array.from({ length: list.length / 2 }, (_, i) => list.slice(2 * i, 2 * i + 2))
    .toReversed()
    .flat();

describe("writeShp", () => {
  it.each(globSync("*.shp", { cwd: directory }))("writes what it read: %s", (file) => {
    const read = readShp(readFileSync(path.join(directory, file)));
    const { header, shapes, reasons } = again(read.records.map(({ shape }) => shape));
    expect(shapes).toEqual(read.records.map(({ shape }) => shape));
    expect(header).toEqual(read.header);
    expect(reasons).toEqual([]);
  });

  it("writes an empty file, and one of null shapes", () => {
    expect(again([], { type: "polygon" })).toMatchObject({
      header: { type: "polygon", box: [0, 0, 0, 0] },
      shapes: [],
    });
    expect(again([null, null], { type: "point" })).toMatchObject({
      header: { type: "point" },
      shapes: [null, null],
    });
    expect(again([null]).header.type).toBeNull();
  });

  it("works out the boxes, and does not take those that it gets", () => {
    const wrong = { ...line([3, 4, 1, 2]), box: [0, 0, 0, 0] as const };
    const { header, shapes } = again([wrong, line([5, 5, 6, 0])]);
    expect(shapes[0]).toMatchObject({ box: [1, 2, 3, 4] });
    expect(header.box).toEqual([1, 0, 6, 5]);
  });

  it("converts positions", () => {
    const { shapes, header } = again([line([1, 2, 3, 4])], { project: (x, y) => [x * 10, y] });
    expect(shapes[0]).toMatchObject({ positions: Float64Array.of(10, 2, 30, 4) });
    expect(header.box).toEqual([10, 2, 30, 4]);
  });

  it("does not change what it gets", () => {
    const shape = polygon(reversed(CLOCKWISE).slice(2));
    const before = structuredClone(shape);
    again([shape], { project: (x, y) => [-x, y] });
    expect(shape).toEqual(before);
  });
});

describe("the rings of polygons", () => {
  const right = { positions: Float64Array.from([...CLOCKWISE, ...HOLE]) };

  it.each([
    ["the wrong way", [...reversed(CLOCKWISE), ...reversed(HOLE)], undefined],
    ["the same way", [...CLOCKWISE, ...reversed(HOLE)], "ignore"],
    ["right", [...CLOCKWISE, ...HOLE], undefined],
  ] as const)("are wound as the specification says when they wind %s", (_, positions, winding) => {
    const { shapes, reasons } = again([polygon(positions, [0, 5])], winding && { winding });
    expect(shapes[0]).toMatchObject(right);
    expect(reasons).toEqual([]);
  });

  it("are closed, with their Z and M", () => {
    const open = {
      ...polygon(CLOCKWISE.slice(0, 8)),
      z: Float64Array.of(1, 2, 3, 4),
      m: Float64Array.of(5, 6, 7, NaN),
    };
    expect(again([open]).shapes[0]).toMatchObject({
      positions: Float64Array.from(CLOCKWISE),
      z: Float64Array.of(1, 2, 3, 4, 1),
      m: Float64Array.of(5, 6, 7, NaN, 5),
    });
  });

  it("take their Z along when they are turned", () => {
    const turned = { ...polygon(reversed(CLOCKWISE)), z: Float64Array.of(1, 2, 3, 4, 1) };
    expect(again([turned]).shapes[0]).toMatchObject({ z: Float64Array.of(1, 4, 3, 2, 1) });
  });
});

describe("Z and M", () => {
  it("are filled in where only some shapes have them", () => {
    const point = { type: "point", x: 1, y: 2 } as const;
    const { shapes, reasons, header } = again([point, { ...point, z: 3 }, { ...point, m: 4 }]);
    expect(shapes).toEqual([
      { ...point, z: 0 },
      { ...point, z: 3 },
      { ...point, z: 0, m: 4 },
    ]);
    expect(header).toMatchObject({ code: 11, zRange: [0, 3], mRange: [4, 4] });
    expect(reasons).toEqual([
      ["missingZ", 1],
      ["missingZ", 3],
    ]);
  });
});

describe("shapes that cannot be written", () => {
  const point = { type: "point", x: 1, y: 2 } as const;

  it.each<[string, ShapeInput]>([
    ["otherType", line([0, 0, 1, 1])],
    ["notANumber", { ...point, x: NaN }],
    ["notANumber", { ...point, y: Infinity }],
    ["notANumber", { ...point, z: NaN }],
  ])("throw, or become null: %s", (reason, shape) => {
    expect(() => writeShp([point, shape])).toThrow(ShapefileError);
    const { shapes, reasons } = again([point, shape], { errors: "report" });
    expect(shapes).toMatchObject([point, null]);
    expect(reasons).toEqual([[reason, 2]]);
  });

  it.each([
    [1, 2, NaN, 4, 5, 6],
    [1, 2, 3, -Infinity],
  ])("throw for a list with %s, %s, %s, %s", (...list) => {
    expect(() => writeShp([line(list)])).toThrow(expect.objectContaining({ reason: "notANumber" }));
  });

  it.each<[string, ShapeInput]>([
    ["parts that do not begin with 0", line([0, 0, 1, 1], [1])],
    ["parts out of order", line([0, 0, 1, 1, 2, 2], [0, 2, 1])],
    ["a part after the end", line([0, 0, 1, 1], [0, 5])],
    ["half a position", line([0, 0, 1])],
    ["too few Z", { ...line([0, 0, 1, 1]), z: Float64Array.of(1) }],
    ["too many M", { ...line([0, 0, 1, 1]), m: Float64Array.of(1, 2, 3) }],
  ])("throw when they have %s", (_, shape) => {
    expect(() => writeShp([shape])).toThrow(expect.objectContaining({ reason: "invalidRecord" }));
  });

  it("are null when nothing is left of them, with a report", () => {
    const { shapes, reasons } = again([line([], []), line([0, 0, 1, 1], [0, 0])]);
    expect(shapes).toMatchObject([null, { parts: Uint32Array.of(0) }]);
    expect(reasons).toEqual([
      ["noPoints", 1],
      ["emptyPart", 2],
    ]);
  });

  it("are written as they are when they are too short, with a report", () => {
    expect(again([line([1, 1])]).reasons).toEqual([["tooShort", 1]]);
    expect(again([polygon([1, 1, 2, 2, 1, 1])]).reasons).toEqual([["tooShort", 1]]);
  });

  it("are too many for a file of 2 GB", () => {
    // With the Z and M of the first one, each position of the others has 32 bytes.
    const one = { z: Float64Array.of(3), m: Float64Array.of(4), positions: Float64Array.of(1, 2) };
    const large: ShapeInput[] = [{ type: "multipoint", ...one }];
    const positions = new Float64Array(10_000_000);
    for (let i = 0; i < 14; i += 1) {
      large.push({ type: "multipoint", positions });
    }
    expect(() => writeShp(large)).toThrow(expect.objectContaining({ reason: "tooLarge" }));
  });
});
