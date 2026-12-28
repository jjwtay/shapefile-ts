import { describe, expect, it } from "vitest";

import { readShp, ShapefileError, type ShapefileReport } from "../src/index.js";
import { content, poly, shp } from "./support/build-shp.js";

const point = (x: number, y: number) => content(["int", [1]], ["double", [x, y]]);

/** Reads with `errors: "report"`: the types of the shapes, and the reasons of the reports. */
function read(bytes: Uint8Array) {
  const reports: ShapefileReport[] = [];
  const { records } = readShp(bytes, {
    errors: "report",
    onReport: (report) => reports.push(report),
  });
  return {
    shapes: records.map(({ shape }) => shape?.type ?? null),
    reasons: reports.map(({ reason, record }) => [reason, record]),
    records,
    reports,
  };
}

describe("a file that is not a .shp", () => {
  it.each([
    ["too short", new Uint8Array(99)],
    ["another file code", shp(1, [], { fileCode: 1234 })],
    ["another type of shape", shp(4, [])],
  ])("is an error, also with errors: report: %s", (_, bytes) => {
    expect(() => readShp(bytes, { errors: "report" })).toThrow(ShapefileError);
  });
});

describe("the header", () => {
  it("may have another version", () => {
    expect(read(shp(1, [point(1, 2)], { version: 999 }))).toMatchObject({
      shapes: ["point"],
      reasons: [["wrongVersion", undefined]],
    });
  });

  it.each([0, 100, 5000])("may state a wrong length: %i bytes", (statedBytes) => {
    expect(read(shp(1, [point(1, 2), point(3, 4)], { statedBytes }))).toMatchObject({
      shapes: ["point", "point"],
      reasons: [["wrongLength", undefined]],
    });
  });

  it("tells where the records end when something else follows", () => {
    const file = shp(1, [point(1, 2)]);
    const longer = new Uint8Array(file.length + 40).fill(0xab);
    longer.set(file);
    expect(read(longer)).toMatchObject({
      shapes: ["point"],
      reasons: [["wrongLength", undefined]],
    });
  });
});

describe("a record", () => {
  it("may have another type than the file", () => {
    expect(read(shp(3, [poly(3, [[0, 0, 1, 1]]), point(2, 3)]))).toMatchObject({
      shapes: ["polyline", "point"],
      reasons: [["otherType", 2]],
    });
  });

  it.each([
    ["of an unknown type", content(["int", [77]]), "unknownType"],
    ["without all of its values", content(["int", [1]], ["double", [1]]), "invalidRecord"],
    [
      "with more points than it has room for",
      content(["int", [3]], ["double", [0, 0, 0, 0]], ["int", [1, 2_000_000_000, 0]]),
      "invalidRecord",
    ],
    [
      "with a negative count",
      content(["int", [3]], ["double", [0, 0, 0, 0]], ["int", [1, -5, 0]]),
      "invalidRecord",
    ],
    [
      "with parts in the wrong order",
      content(
        ["int", [3]],
        ["double", [0, 0, 0, 0]],
        ["int", [2, 2, 1, 0]],
        ["double", [0, 0, 1, 1]],
      ),
      "invalidRecord",
    ],
    [
      "with a part after its last point",
      content(
        ["int", [3]],
        ["double", [0, 0, 0, 0]],
        ["int", [2, 2, 0, 9]],
        ["double", [0, 0, 1, 1]],
      ),
      "invalidRecord",
    ],
  ])("%s has no shape, and the next one keeps its number", (_, bad, reason) => {
    const file = shp(3, [bad, poly(3, [[0, 0, 1, 1]])]);
    expect(() => readShp(file)).toThrow(ShapefileError);
    const { shapes, records, reports } = read(file);
    expect(shapes).toEqual([null, "polyline"]);
    expect(records[1]?.number).toBe(2);
    expect(reports).toContainEqual(expect.objectContaining({ reason, record: 1, offset: 100 }));
  });

  it("may have parts without points, which are left out", () => {
    const { records, reasons } = read(shp(3, [poly(3, [[], [0, 0, 1, 1], [], [2, 2, 3, 3], []])]));
    expect(records[0]?.shape).toMatchObject({ parts: Uint32Array.of(0, 2) });
    expect(reasons).toEqual([["emptyPart", 1]]);
  });

  it("has no shape when it has no points", () => {
    expect(read(shp(5, [poly(5, []), poly(5, [[]])]))).toMatchObject({
      shapes: [null, null],
      reasons: [
        ["noPoints", 1],
        ["noPoints", 2],
      ],
    });
  });

  it("has no shape when it has no parts, whatever else it has", () => {
    const record = content(
      ["int", [5]],
      ["double", [0, 0, 0, 0]],
      ["int", [0, 1]],
      ["double", [1, 1]],
    );
    expect(read(shp(5, [record]))).toMatchObject({ shapes: [null], reasons: [["noPoints", 1]] });
    expect(readShp(shp(5, [record])).records).toHaveLength(1);
  });

  it("may have positions that are not numbers", () => {
    const { shapes, reasons } = read(
      shp(1, [point(Number.NaN, 2), poly(3, [[0, 0, Number.NaN, 1]])]),
    );
    expect(shapes).toEqual([null, "polyline"]);
    expect(reasons).toEqual([
      ["notANumber", 1],
      ["otherType", 2],
      ["notANumber", 2],
    ]);
  });
});

it("reads the records before the place where a file is cut off", () => {
  const file = shp(1, [point(1, 2), point(3, 4)]);
  for (const cut of [file.length - 1, file.length - 20, file.length - 25]) {
    const bytes = file.subarray(0, cut);
    expect(() => readShp(bytes)).toThrow(/cut off/);
    const { shapes, reasons } = read(bytes);
    expect(shapes).toEqual(["point"]);
    expect(reasons).toContainEqual(["cutOff", 2]);
  }
});

it("says where the error is", () => {
  expect.assertions(1);
  try {
    readShp(shp(1, [point(1, 2), content(["int", [77]])]));
  } catch (error) {
    expect(error).toMatchObject({
      name: "ShapefileError",
      reason: "unknownType",
      record: 2,
      offset: 128,
    });
  }
});

it("always reports what it repairs, also with errors: throw", () => {
  const reports: ShapefileReport[] = [];
  readShp(shp(1, [point(1, 2)], { version: 1 }), { onReport: (report) => reports.push(report) });
  expect(reports).toHaveLength(1);
});
