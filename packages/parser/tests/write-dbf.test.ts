import { describe, expect, it } from "vitest";

import {
  type AttributeValue,
  readDbf,
  type ReadDbfOptions,
  ShapefileError,
  type ShapefileReport,
  type TableInput,
  writeDbf,
  type WriteDbfOptions,
} from "../src/index.js";

/** Writes a table, reads it again, and keeps the reasons of the reports. */
function again(table: TableInput, options: WriteDbfOptions = {}, reading: ReadDbfOptions = {}) {
  const reasons: (string | number | undefined)[][] = [];
  const onReport = ({ reason, record }: ShapefileReport) => reasons.push([reason, record]);
  const { dbf, cpg, renamed } = writeDbf(table, { ...options, onReport });
  const read = readDbf(dbf, {
    cpg,
    ...reading,
    onReport: ({ message }) => expect.unreachable(message),
  });
  return { ...read, renamed, reasons, rows: read.records.map(({ attributes }) => attributes) };
}

/** The field and the values that one column becomes. */
function column(values: readonly AttributeValue[], reading: ReadDbfOptions = {}) {
  const { fields, rows, reasons } = again(
    { records: values.map((A) => ({ attributes: { A } })) },
    {},
    reading,
  );
  const [{ type, width, decimals } = { type: "", width: 0, decimals: 0 }] = fields;
  return { field: [type, width, decimals], values: rows.map(({ A }) => A), reasons };
}

describe("a field without a type gets one from its values", () => {
  it.each<[string, AttributeValue[], (string | number)[]]>([
    ["integers", [1, -20, null], ["N", 3, 0]],
    ["numbers", [1.5, -20.125, 3], ["N", 7, 3]],
    ["booleans", [true, false, null], ["L", 1, 0]],
    ["dates", ["2026-12-28", null, "0001-01-01"], ["D", 8, 0]],
    ["text", ["a", "Zürich", null], ["C", 7, 0]],
    ["text of which some are dates", ["2026-12-28", "x"], ["C", 10, 0]],
    ["what looks like a date and is none", ["2026-02-30"], ["C", 10, 0]],
    ["nothing", [null, null], ["C", 1, 0]],
    ["very small and very large numbers", [1.5e-10, 1e300, -5e-324, 0.1], ["F", 24, 15]],
    ["numbers with many digits", [0.1 + 0.2, Math.PI, 1 / 3], ["F", 24, 15]],
  ])("%s", (_, values, field) => {
    expect(column(values)).toEqual({ field, values, reasons: [] });
  });

  it.each([1e20, 2 ** 53, -1e300])(
    "numbers above the safe integers, which are read again: %s",
    (value) => {
      expect(column([value, 1])).toEqual({ field: ["F", 24, 15], values: [value, 1], reasons: [] });
    },
  );

  it("large integers", () => {
    const values = [9007199254740993n, 1n, null];
    expect(column(values, { inexactIntegers: "bigint" })).toEqual({
      field: ["N", 16, 0],
      values,
      reasons: [],
    });
  });

  it("values of several types become text, with a report", () => {
    expect(column([1, "a", true])).toEqual({
      field: ["C", 4, 0],
      values: ["1", "a", "true"],
      reasons: [["mixedField", undefined]],
    });
  });

  it("numbers that are none become null, with a report", () => {
    expect(column([NaN, 1, Infinity])).toMatchObject({
      values: [null, 1, null],
      reasons: [
        ["invalidValue", 1],
        ["invalidValue", 3],
      ],
    });
  });

  it("text that is too long is cut between characters, with a report", () => {
    const { field, values, reasons } = column([`${"a".repeat(253)}é`, "é".repeat(200)]);
    expect(field).toEqual(["C", 254, 0]);
    expect(values).toEqual(["a".repeat(253), "é".repeat(127)]);
    expect(reasons).toEqual([
      ["cutText", 1],
      ["cutText", 2],
    ]);
  });
});

/** Writes one value into a field. */
const one = (value: AttributeValue, field: object, options: WriteDbfOptions = {}) =>
  again({ fields: [{ name: "A", ...field }], records: [{ attributes: { A: value } }] }, options);

describe("the fields of the application", () => {
  it("are used as they are", () => {
    const fields = [
      { name: "B", type: "N", width: 10, decimals: 2 },
      { name: "A", type: "C", width: 5 },
      { name: "C", type: "D" },
    ];
    const { rows, ...file } = again({ fields, records: [{ attributes: { A: "x", B: 1.25 } }] });
    expect(file.fields).toEqual([
      fields[0],
      { ...fields[1], decimals: 0 },
      { name: "C", type: "D", width: 8, decimals: 0 },
    ]);
    expect(rows).toEqual([{ B: 1.25, A: "x", C: null }]);
  });

  it("take only what is known of them", () => {
    expect(one(1.5, { decimals: 3 }).fields).toMatchObject([{ type: "N", width: 5, decimals: 3 }]);
    expect(one("x", { width: 9 }).fields).toMatchObject([{ type: "C", width: 9 }]);
    expect(one("2026-12-28", { width: 20 }).fields).toMatchObject([{ type: "D", width: 8 }]);
  });

  it("leave out other attributes, with one report", () => {
    const attributes = { A: "x", B: 1 };
    const { rows, reasons } = again({
      fields: [{ name: "A" }],
      records: [{ attributes }, { attributes }],
    });
    expect(rows).toEqual([{ A: "x" }, { A: "x" }]);
    expect(reasons).toEqual([["unknownField", undefined]]);
  });

  it("of types that are not written are left out", () => {
    const { fields, reasons } = again({
      fields: [{ name: "M", type: "M", width: 10 }, { name: "A" }],
      records: [{ attributes: { A: 1 } }],
    });
    expect(fields.map(({ name }) => name)).toEqual(["A"]);
    expect(reasons).toEqual([["unknownField", undefined]]);
  });

  it("round numbers only as far as they have to, with a report", () => {
    const exact = one(1e-9, { type: "F", width: 19, decimals: 5 });
    expect(exact).toMatchObject({ rows: [{ A: 1e-9 }], reasons: [] });
    const rounded = one(Math.PI, { type: "N", width: 6, decimals: 4 });
    expect(rounded).toMatchObject({
      rows: [{ A: Number(Math.PI.toFixed(4)) }],
      reasons: [["roundedNumber", 1]],
    });
  });

  it.each<[string, AttributeValue, object]>([
    ["doesNotFit", 123456, { type: "N", width: 5 }],
    ["doesNotFit", 1.5, { type: "N", width: 5, decimals: 0 }],
    ["doesNotFit", 123456n, { type: "N", width: 5 }],
    ["invalidValue", "12", { type: "N", width: 5 }],
    ["invalidValue", "28.12.2026", { type: "D" }],
    ["invalidValue", 1, { type: "L" }],
  ])("do not take what they cannot have: %s", (reason, value, field) => {
    expect(() => one(value, field)).toThrow(expect.objectContaining({ reason, record: 1 }));
    expect(one(value, field, { errors: "report" })).toMatchObject({
      rows: [{ A: null }],
      reasons: [[reason, 1]],
    });
  });
});

describe("the names of the fields", () => {
  it("have at most 10 bytes and are all different, and the renamed ones are listed", () => {
    const attributes = {
      population_2025: 1,
      population_2026: 2,
      name: "x",
      NAME: "y",
      Einwohnerzählung: 3,
      "": 4,
    };
    const { rows, renamed, reasons } = again({ records: [{ attributes }] });
    expect(rows).toEqual([
      { population: 1, populati_1: 2, name: "x", NAME_1: "y", Einwohnerz: 3, FIELD: 4 },
    ]);
    expect(renamed).toEqual([
      { from: "population_2025", to: "population" },
      { from: "population_2026", to: "populati_1" },
      { from: "NAME", to: "NAME_1" },
      { from: "Einwohnerzählung", to: "Einwohnerz" },
      { from: "", to: "FIELD" },
    ]);
    expect(reasons).toEqual(renamed.map(() => ["renamedField", undefined]));
  });

  it("are cut between characters", () => {
    expect(again({ records: [{ attributes: { aaaaaaaaaé: 1 } }] }).renamed).toEqual([
      { from: "aaaaaaaaaé", to: "aaaaaaaaa" },
    ]);
  });
});

describe("the file", () => {
  it("has the date, and says that it is UTF-8", () => {
    const { dbf, cpg } = writeDbf({ records: [{ attributes: { A: 1 } }] }, { date: "2026-12-28" });
    expect([...dbf.subarray(0, 4)]).toEqual([3, 126, 12, 28]);
    expect(new TextDecoder().decode(cpg)).toBe("UTF-8");
    expect(dbf.at(-1)).toBe(0x1a);
    expect(() => writeDbf({ records: [] }, { date: "today" })).toThrow(TypeError);
  });

  it("has a field when there is none, since programs need one", () => {
    expect(again({ records: [{}, {}] })).toMatchObject({
      fields: [{ name: "FID", type: "N" }],
      rows: [{ FID: 0 }, { FID: 1 }],
      reasons: [["addedField", undefined]],
    });
  });

  it("keeps rows that are marked as deleted", () => {
    const records = [{ attributes: { A: 1 } }, { attributes: { A: 2 }, deleted: true }] as const;
    expect(again({ records }).rows).toEqual([{ A: 1 }]);
    expect(again({ records }, {}, { deleted: "mark" }).records[1]).toMatchObject({ deleted: true });
  });

  it("does not take what every object has for an attribute", () => {
    const records = [{ attributes: { valueOf: "a" } }, {}] as const;
    expect(again({ records }).rows).toEqual([{ valueOf: "a" }, { valueOf: null }]);
  });

  it("can have names that objects have", () => {
    const attributes = Object.fromEntries([["__proto__", 1]]);
    expect(Object.entries(again({ records: [{ attributes }] }).rows[0] ?? {})).toEqual([
      ["__proto__", 1],
    ]);
  });

  it("cannot have more fields or longer rows than the header can state", () => {
    const many = Object.fromEntries(Array.from({ length: 2100 }, (_, i) => [`f${i}`, 1]));
    const wide = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`f${i}`, "a".repeat(254)]),
    );
    for (const attributes of [many, wide]) {
      expect(() => writeDbf({ records: [{ attributes }] })).toThrow(ShapefileError);
    }
  });
});
