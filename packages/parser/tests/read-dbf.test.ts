import { describe, expect, expectTypeOf, it } from "vitest";

import {
  type Attributes,
  readDbf,
  type ReadDbfOptions,
  ShapefileError,
  type ShapefileReport,
} from "../src/index.js";
import { dbf, type FieldSpec } from "./support/build-dbf.js";

/** The values of a file with one field, and what was reported. */
function column(field: FieldSpec, values: readonly string[], options: ReadDbfOptions = {}) {
  const reports: ShapefileReport[] = [];
  const { records } = readDbf(
    dbf(
      [field],
      values.map((value) => [value]),
    ),
    { ...options, onReport: (report) => reports.push(report) },
  );
  return {
    values: records.map(({ attributes }) => attributes[field[0]]),
    reasons: reports.map(({ reason, record }) => [reason, record]),
  };
}

describe("the fields", () => {
  it("have a name, a type, a width and decimals", () => {
    const file = dbf(
      [
        ["NAME", "C", 20],
        ["AREA", "N", 12, 3],
      ],
      [],
    );
    expect(readDbf(file)).toEqual({
      fields: [
        { name: "NAME", type: "C", width: 20, decimals: 0 },
        { name: "AREA", type: "N", width: 12, decimals: 3 },
      ],
      encoding: "utf-8",
      records: [],
    });
  });

  it("may be followed by bytes that belong to no field", () => {
    const file = dbf([["A", "C", 3]], [["x"]], { padding: 263 });
    expect(readDbf(file).records).toEqual([{ number: 1, attributes: { A: "x" } }]);
  });

  it("get different names when the file has one twice", () => {
    const reports: ShapefileReport[] = [];
    const file = dbf(
      [
        ["A", "C", 1],
        ["A", "C", 1],
        ["A_1", "C", 1],
      ],
      [["x", "y", "z"]],
    );
    const { records } = readDbf(file, { onReport: (report) => reports.push(report) });
    expect(records[0]?.attributes).toEqual({ A: "x", A_2: "y", A_1: "z" });
    expect(reports).toMatchObject([{ reason: "duplicateField", file: "dbf" }]);
  });

  it("can have a name that objects have", () => {
    const { records } = readDbf(dbf([["__proto__", "C", 1]], [["x"]]));
    expect(Object.entries(records[0]?.attributes ?? {})).toEqual([["__proto__", "x"]]);
  });

  it("of a type that is not read are left out, with a report", () => {
    const reports: ShapefileReport[] = [];
    const file = dbf(
      [
        ["MEMO", "G", 10],
        ["A", "C", 1],
      ],
      [["1", "x"]],
    );
    const read = readDbf(file, { onReport: (report) => reports.push(report) });
    expect(read.records[0]?.attributes).toEqual({ A: "x" });
    expect(read.fields).toHaveLength(2);
    expect(reports).toMatchObject([{ reason: "unknownField" }]);
  });
});

describe("values", () => {
  it("of text lose the space after them, and not before", () => {
    expect(column(["A", "C", 8], ["ab", " ab ", "", "ab\0cd", "\0"])).toEqual({
      values: ["ab", " ab", null, "ab", null],
      reasons: [],
    });
  });

  it("of text of every length are whole, wherever they stop being ASCII", () => {
    const ascii = Array.from({ length: 40 }, (_, i) =>
      "abcdefghijklmnopq".repeat(3).slice(0, i + 1),
    );
    expect(column(["A", "C", 40], ascii)).toEqual({ values: ascii, reasons: [] });
    const others = ascii.slice(0, 36).map((text) => `${text.slice(1)}\u00e9 ${text}`.slice(0, 40));
    const file = dbf(
      [["A", "C", 40]],
      others.map((text) => [text]),
    );
    const { records } = readDbf(file, { cpg: "windows-1252" });
    expect(records.map(({ attributes }) => attributes["A"])).toEqual(
      others.map((text) => text.trimEnd()),
    );
  });

  it("of text end at the first zero, whatever is after it", () => {
    const texts = ["ab \0  ", "\0ab", "  \0", "a\0b\0", "abcdef\0", "      \0x"];
    expect(column(["A", "C", 8], texts).values).toEqual(["ab", null, null, "a", "abcdef", null]);
  });

  it.each(["N", "F"])("of numbers: %s", (type) => {
    expect(
      column([`A`, type, 10, 3], ["1.5", "   -2.250", ".5", "1e3", "+7", "", "***", "\0\0"]),
    ).toEqual({ values: [1.5, -2.25, 0.5, 1000, 7, null, null, null], reasons: [] });
  });

  it("of dates are text, without a time zone", () => {
    expect(column(["A", "D", 8], ["20261228", "", "00000000", "0"])).toEqual({
      values: ["2026-12-28", null, null, null],
      reasons: [],
    });
  });

  it("of dates are days that exist, also in leap years", () => {
    const days = ["20240229", "20000229", "19000229", "20230229", "20260431", "20261231"];
    const { values, reasons } = column(["A", "D", 8], [...days, "20260001", "20260100"]);
    expect(values).toEqual([
      "2024-02-29",
      "2000-02-29",
      null,
      null,
      null,
      "2026-12-31",
      null,
      null,
    ]);
    expect(reasons).toHaveLength(5);
  });

  it("of dates may be written as in the United States, in a wider field", () => {
    expect(column(["A", "D", 23], ["04/25/1989", "13/01/2000"])).toEqual({
      values: ["1989-04-25", null],
      reasons: [["invalidValue", 2]],
    });
  });

  it("of booleans", () => {
    expect(column(["A", "L", 1], ["T", "t", "Y", "y", "F", "f", "N", "n", "?", ""])).toEqual({
      values: [true, true, true, true, false, false, false, false, null, null],
      reasons: [],
    });
  });

  it("that are not of their type are null, with a report", () => {
    expect(column(["A", "N", 5], ["12abc", "1"])).toEqual({
      values: [null, 1],
      reasons: [["invalidValue", 1]],
    });
    expect(column(["A", "D", 8], ["2026122", "20261340"]).reasons).toEqual([
      ["invalidValue", 1],
      ["invalidValue", 2],
    ]);
    expect(column(["A", "L", 1], ["x"]).reasons).toEqual([["invalidValue", 1]]);
  });
});

describe("integers that a number would change", () => {
  const field: FieldSpec = ["ID", "N", 18];
  const ids = ["9007199254740993", "12"];

  it("are an error, or are left out", () => {
    expect(() => column(field, ids)).toThrow(ShapefileError);
    expect(() => column(field, ids)).toThrow(/ID.*9007199254740993/);
    expect(column(field, ids, { errors: "report" })).toEqual({
      values: [null, 12],
      reasons: [["inexactInteger", 1]],
    });
  });

  it("are rounded, or make the whole field bigints or text", () => {
    expect(column(field, ids, { inexactIntegers: "round" }).values).toEqual([9007199254740992, 12]);
    expect(column(field, ids, { inexactIntegers: "bigint" }).values).toEqual([
      9007199254740993n,
      12n,
    ]);
    expect(column(field, ids, { inexactIntegers: "text" }).values).toEqual(ids);
  });

  it("cannot be in a narrow field, which has numbers", () => {
    expect(column(["ID", "N", 15], ["12"], { inexactIntegers: "bigint" }).values).toEqual([12]);
    expect(column(["ID", "N", 18, 2], ["12"], { inexactIntegers: "text" }).values).toEqual([12]);
  });
});

describe("rows", () => {
  const file = dbf([["A", "C", 1]], [["x"], ["y"], ["z"]], { deleted: [1] });

  it("that are deleted are left out, and the others keep their numbers", () => {
    expect(readDbf(file).records).toEqual([
      { number: 1, attributes: { A: "x" } },
      { number: 3, attributes: { A: "z" } },
    ]);
  });

  it("that are deleted can be given with a mark", () => {
    expect(readDbf(file, { deleted: "mark" }).records[1]).toEqual({
      number: 2,
      deleted: true,
      attributes: { A: "y" },
    });
  });

  it("before the place where the file is cut off are read", () => {
    const reports: ShapefileReport[] = [];
    const cut = file.subarray(0, file.length - 2);
    expect(() => readDbf(cut)).toThrow(/cut off/);
    const { records } = readDbf(cut, {
      errors: "report",
      onReport: (report) => reports.push(report),
    });
    expect(records.map(({ number }) => number)).toEqual([1]);
    expect(reports).toMatchObject([{ reason: "cutOff", record: 3 }]);
  });

  it("that the header does not count are not read", () => {
    const reports: ShapefileReport[] = [];
    const { records } = readDbf(dbf([["A", "C", 1]], [["x"], ["y"]], { statedRows: 1 }), {
      onReport: (report) => reports.push(report),
    });
    expect(records).toHaveLength(1);
    expect(reports).toMatchObject([{ reason: "wrongLength" }]);
  });
});

it.each([
  ["too short", new Uint8Array(20)],
  ["with a header longer than the file", dbf([["A", "C", 1]], []).subarray(0, 40)],
  ["of zeros", new Uint8Array(100)],
])("a file that is not a .dbf is an error: %s", (_, bytes) => {
  expect(() => readDbf(bytes, { errors: "report" })).toThrow(ShapefileError);
});

it("has types", () => {
  expectTypeOf<Attributes>().toEqualTypeOf<
    Readonly<Record<string, string | number | bigint | boolean | null>>
  >();
});
