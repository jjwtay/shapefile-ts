import { describe, expect, expectTypeOf, it } from "vitest";

import {
  type Attributes,
  readShapefile,
  type ReadShapefileOptions,
  ShapefileError,
  type ShapefileReport,
} from "../src/index.js";
import { dbf, utf8 } from "./support/build-dbf.js";
import { content, poly, shp } from "./support/build-shp.js";

const point = (x: number, y: number) => content(["int", [1]], ["double", [x, y]]);
const names = (...values: string[]) =>
  dbf(
    [["NAME", "C", 5]],
    values.map((value) => [value]),
  );
const THREE = shp(1, [point(1, 1), point(2, 2), point(3, 3)]);

function read(files: Parameters<typeof readShapefile>[0], options: ReadShapefileOptions = {}) {
  const reports: ShapefileReport[] = [];
  const shapefile = readShapefile(files, { ...options, onReport: (r) => reports.push(r) });
  return {
    ...shapefile,
    rows: shapefile.records.map(({ number, shape, attributes }) => [
      number,
      shape?.type === "point" ? shape.x : null,
      attributes["NAME"],
    ]),
    reasons: reports.map(({ reason, file }) => [reason, file]),
  };
}

const project = (x: number, y: number) => [x * 10, -y] as const;
const projectFrom = (prj: string | undefined) =>
  prj === "TEN" ? (x: number, y: number) => [x * 10, y] as const : undefined;

type Named = { readonly NAME: string };
const isAttributes = (attributes: Attributes): attributes is Named =>
  typeof attributes["NAME"] === "string";

describe("readShapefile", () => {
  it("puts each shape together with its attributes", () => {
    const files = { shp: THREE, dbf: names("a", "b", "c"), prj: utf8("WKT"), cpg: utf8("UTF-8") };
    expect(readShapefile(files)).toEqual({
      type: "point",
      box: [1, 2, 3, 4],
      fields: [{ name: "NAME", type: "C", width: 5, decimals: 0 }],
      encoding: "utf-8",
      prj: "WKT",
      records: [
        { number: 1, shape: { type: "point", x: 1, y: 1 }, attributes: { NAME: "a" } },
        { number: 2, shape: { type: "point", x: 2, y: 2 }, attributes: { NAME: "b" } },
        { number: 3, shape: { type: "point", x: 3, y: 3 }, attributes: { NAME: "c" } },
      ],
    });
  });

  it("reads the text in the encoding of the .cpg", () => {
    const file = dbf([["NAME", "C", 5]], [[Uint8Array.of(0x82)]]);
    expect(read({ dbf: file, cpg: utf8("437") }).rows).toEqual([[1, null, "é"]]);
  });

  it("leaves out the shape of a deleted row, and nothing moves", () => {
    const file = dbf([["NAME", "C", 5]], [["a"], ["b"], ["c"]], { deleted: [1] });
    expect(read({ shp: THREE, dbf: file })).toMatchObject({
      rows: [
        [1, 1, "a"],
        [3, 3, "c"],
      ],
      reasons: [],
    });
    expect(read({ shp: THREE, dbf: file }, { deleted: "mark" }).records[1]).toMatchObject({
      number: 2,
      deleted: true,
      shape: { x: 2 },
    });
  });

  it("reads a .shp without a .dbf, and a .dbf without a .shp", () => {
    expect(read({ shp: THREE })).toMatchObject({
      fields: [],
      records: [{ attributes: {} }, { attributes: {} }, { attributes: {} }],
      reasons: [],
    });
    expect(read({ dbf: names("a") })).toMatchObject({
      type: null,
      box: null,
      rows: [[1, null, "a"]],
      reasons: [],
    });
    expect(() => readShapefile({})).toThrow(/\.shp or a \.dbf/);
  });

  it("reads files with another number of rows than shapes", () => {
    expect(read({ shp: THREE, dbf: names("a", "b") })).toMatchObject({
      rows: [
        [1, 1, "a"],
        [2, 2, "b"],
        [3, 3, null],
      ],
      reasons: [["missingAttributes", "dbf"]],
    });
    expect(read({ shp: shp(1, [point(1, 1)]), dbf: names("a", "b") })).toMatchObject({
      rows: [
        [1, 1, "a"],
        [2, null, "b"],
      ],
      reasons: [["missingShape", "shp"]],
    });
  });

  it("reads the shapes when the .dbf cannot be read, with errors: report", () => {
    const files = { shp: THREE, dbf: new Uint8Array(100) };
    expect(() => readShapefile(files)).toThrow(ShapefileError);
    expect(read(files, { errors: "report" })).toMatchObject({
      records: [{ attributes: {} }, { attributes: {} }, { attributes: {} }],
      reasons: [["wrongFormat", "dbf"]],
    });
    expect(() => readShapefile({ shp: new Uint8Array(100) }, { errors: "report" })).toThrow(
      ShapefileError,
    );
  });
});

/** What `proj4` gives is a list of numbers, not a pair. */
const list = (x: number, y: number): number[] => [x + 1, y];
const some = (x: number, y: number) => (x === 1 ? [NaN, NaN] : [x, y]);
const far = (x: number, y: number) => [x === 2 ? Infinity : x, y];

describe("converting positions", () => {
  it("gives the box of what was converted", () => {
    expect(read({ shp: THREE }, { project })).toMatchObject({ box: [10, -3, 30, -1] });
    expect(read({ shp: shp(1, []) }, { project }).box).toBeNull();
  });

  it("takes a list of numbers too, as proj4 gives it", () => {
    expect(read({ shp: THREE }, { project: list }).box).toEqual([2, 1, 4, 3]);
    expect(read({ shp: THREE }, { project: () => [], errors: "report" })).toMatchObject({
      box: null,
      reasons: [
        ["notANumber", "shp"],
        ["notANumber", "shp"],
        ["notANumber", "shp"],
      ],
    });
  });

  it("gives the box of the positions that could be converted", () => {
    const line = poly(3, [[0, 0, 1, 1, 2, 2]]);
    const { box, records, reasons } = read({ shp: shp(3, [line]) }, { project: some });
    expect(reasons).toEqual([["notANumber", "shp"]]);
    expect(box).toEqual([0, 0, 2, 2]);
    expect(records[0]?.shape).toMatchObject({ box: [0, 0, 2, 2] });
    expect(read({ shp: THREE }, { project: far }).box).toEqual([1, 1, 3, 3]);
  });

  it("can depend on the .prj", () => {
    expect(read({ shp: THREE, prj: utf8("TEN") }, { projectFrom }).box).toEqual([10, 1, 30, 3]);
    expect(read({ shp: THREE, prj: utf8("ONE") }, { projectFrom }).box).toEqual([1, 2, 3, 4]);
    expect(read({ shp: THREE }, { projectFrom }).box).toEqual([1, 2, 3, 4]);
  });
});

describe("attributes with a type", () => {
  it("are checked", () => {
    const files = { shp: THREE, dbf: names("a", "", "c") };
    expect(() => readShapefile(files, { isAttributes })).toThrow(/Record 2/);
    const { records } = readShapefile(files, { isAttributes, errors: "report" });
    expect(records.map(({ number, attributes }) => [number, attributes.NAME])).toEqual([
      [1, "a"],
      [3, "c"],
    ]);
    expectTypeOf(records[0]?.attributes).toEqualTypeOf<Named | undefined>();
    expectTypeOf(readShapefile(files).records[0]?.attributes).toEqualTypeOf<
      Attributes | undefined
    >();
  });
});
