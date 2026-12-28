import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  openShapefile,
  openShapefiles,
  readDbf,
  type ReadDbfOptions,
  readShapefiles,
  type ShapefileReport,
  writeDbf,
} from "../src/index.js";
import { dbf, latin, utf8 } from "./support/build-dbf.js";
import { all, counted } from "./support/counted.js";

const file = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/dbase/${name}`, import.meta.url)));

function read(name: string, options: ReadDbfOptions = {}) {
  const reports: ShapefileReport[] = [];
  const { fields, records } = readDbf(file(name), {
    ...options,
    onReport: (report) => reports.push(report),
  });
  return {
    fields,
    rows: records.map(({ attributes }) => attributes),
    reasons: reports.map(({ reason, record }) => [reason, record]),
  };
}

const table = (block: string) => dbf([["A", "M", 10]], [[block]]);

/** A `.dbt` of dBase III with one memo of these bytes. */
const dbt = (memo: Uint8Array) => {
  const bytes = new Uint8Array(512 + memo.length + 1).fill(0x1a);
  bytes.fill(0, 0, 512);
  bytes.set(memo, 512);
  return bytes;
};

const guess = (memo: Uint8Array) => {
  const { encoding, records } = readDbf(table("1"), { dbt: dbt(memo) });
  return [encoding, records[0]?.attributes["A"]];
};

const number = (width: number, write: (view: DataView) => void) => {
  const bytes = new Uint8Array(width);
  write(new DataView(bytes.buffer));
  return bytes;
};

const values = (type: string, list: readonly Uint8Array[], options: ReadDbfOptions = {}) =>
  readDbf(
    dbf(
      [["A", type, list[0]?.length ?? 0]],
      list.map((value) => [value]),
    ),
    options,
  ).records.map(({ attributes }) => attributes["A"]);

const double = (value: number) => number(8, (view) => view.setFloat64(0, value, true));
const money = (value: bigint) => number(8, (view) => view.setBigInt64(0, value, true));

describe("memos", () => {
  it("of dBase III end with a mark", () => {
    const { rows, reasons } = read("dbase_83.dbf", {
      dbt: file("dbase_83.dbt"),
      encoding: "windows-1252",
    });
    expect(reasons).toEqual([]);
    expect(rows).toHaveLength(67);
    expect(rows[0]?.["DESC"]).toMatch(/^Our Original assortment.*Raspberry Blanc\.$/s);
    expect(rows[9]?.["DESC"]).toMatch(/^Once tasted you.*\(3lbs\. 4oz\)$/s);
    expect(rows[0]).toMatchObject({ ID: 87, NAME: "Assorted Petits Fours", WEIGHT: 5.51 });
  });

  it("of dBase IV have their length", () => {
    const { rows, reasons } = read("dbase_8b.dbf", { dbt: file("dbase_8b.dbt") });
    expect(reasons).toEqual([]);
    expect(rows[0]?.["MEMO"]).toBe("First memo\r\n");
    expect(rows[1]?.["MEMO"]).toBe("Second memo");
    expect(rows.at(-1)?.["MEMO"]).toBeNull();
  });

  it("of FoxPro have their length too", () => {
    const { rows, reasons } = read("dbase_30.dbf", { fpt: file("dbase_30.fpt") });
    expect(reasons).toEqual([]);
    expect(rows).toHaveLength(34);
    expect(rows[0]?.["CLASSES"]).toBe("Domestic Life\r\nWeddings\r\n");
    expect(rows[0]?.["APPNOTES"]).toBeNull();
  });

  it("are null without their file, with one report", () => {
    const { rows, reasons } = read("dbase_8b.dbf");
    expect(reasons).toEqual([["missingMemos", undefined]]);
    expect(rows[0]).toMatchObject({ CHARACTER: "One", MEMO: null });
  });

  it.each<[string, Uint8Array]>([
    ["is after the end", table("99")],
    ["is no number", table("x")],
  ])("are null when the place %s, with a report", (_, bytes) => {
    const reasons: string[] = [];
    const { records } = readDbf(bytes, {
      dbt: dbt(latin("a")),
      onReport: ({ reason }) => reasons.push(reason),
    });
    expect(records[0]?.attributes).toEqual({ A: null });
    expect(reasons).toEqual(["invalidValue"]);
  });

  it("can be longer than a block", () => {
    const text = "0123456789".repeat(1000);
    expect(readDbf(table("1"), { dbt: dbt(latin(text)) }).records[0]?.attributes).toEqual({
      A: text,
    });
  });

  it("are looked at to guess the encoding", () => {
    expect(guess(utf8("Zürich"))).toEqual(["utf-8", "Zürich"]);
    expect(guess(latin("Zürich"))).toEqual(["windows-1252", "Zürich"]);
  });

  it("are found by the name of their file, and read in parts", async () => {
    const [bytes, fpt] = [file("dbase_30.dbf"), file("dbase_30.fpt")];
    const [whole] = await readShapefiles([
      { path: "a.dbf", bytes },
      { path: "a.FPT", bytes: fpt },
    ]);
    expect(whole?.files).toEqual([]);
    const memos = counted(fpt);
    const [open] = await openShapefiles([
      { path: "a.dbf", source: bytes },
      { path: "a.FPT", source: memos.read },
    ]);
    expect(await open?.record(34)).toEqual(whole?.records[33]);
    expect(memos.asked.bytes).toBeLessThan(fpt.length);
    expect(open && (await all(open.records()))).toEqual(whole?.records);
  });

  it("are not read when their field is not asked for", async () => {
    const memos = counted(file("dbase_8b.dbt"));
    const open = await openShapefile(
      { dbf: file("dbase_8b.dbf"), dbt: memos.read },
      { fields: ["CHARACTER"] },
    );
    expect((await open.record(1))?.attributes).toEqual({ CHARACTER: "One" });
    expect(memos.asked.requests).toBe(0);
  });
});

describe("the fields of FoxPro", () => {
  it("are integers, dates with a time, and memos", () => {
    const { rows, fields, reasons } = read("calls.dbf", { fpt: file("calls.fpt") });
    expect(fields.map(({ type }) => type).join("")).toBe("IITTCM");
    expect(rows[0]).toMatchObject({
      CALL_ID: 1,
      CALL_DATE: "1994-11-21T13:35:39",
      // A few hundredths of a second less in the file.
      CALL_TIME: "1899-12-30T13:35:39",
      SUBJECT: "Buy flavored coffees.",
    });
    expect(rows[0]?.["NOTES"]).toMatch(/^Nancy told me about their blends/);
    expect(reasons).toEqual([]);
  });

  it("are amounts of money", () => {
    const { rows, reasons } = read("dbase_31.dbf");
    expect(rows[0]).toMatchObject({ PRODUCTID: 1, PRODUCTNAM: "Chai", UNITPRICE: 18 });
    expect(rows[0]).not.toHaveProperty("_NullFlags");
    expect(rows).toHaveLength(77);
    expect(reasons).toEqual([]);
  });

  it("are text with its length", () => {
    expect(read("dbase_32.dbf")).toMatchObject({ rows: [{ NAME: "Bad Meets Evil" }], reasons: [] });
  });

  it("are numbers with 64 bits", () => {
    expect(values("B", [double(Math.PI), double(-0.1), double(NaN)])).toEqual([
      Math.PI,
      -0.1,
      null,
    ]);
  });

  it("that are empty are null", () => {
    expect(values("T", [new Uint8Array(8), latin("        ")])).toEqual([null, null]);
  });

  it("are money that a number would change", () => {
    const large = money(90071992547409931n);
    expect(values("Y", [money(-12345n)])).toEqual([-1.2345]);
    expect(() => values("Y", [large])).toThrow(
      expect.objectContaining({ reason: "inexactInteger" }),
    );
    expect(values("Y", [large, money(-5n)], { inexactIntegers: "text" })).toEqual([
      "9007199254740.9931",
      "-0.0005",
    ]);
    expect(values("Y", [large], { inexactIntegers: "round" })).toEqual([9007199254740.992]);
  });

  it("are null when the row says so", () => {
    const bytes = dbf(
      [
        ["A", "I", 4],
        ["B", "I", 4],
        ["_NullFlags", "0", 1],
      ],
      [
        [Uint8Array.of(1, 0, 0, 0), Uint8Array.of(2, 0, 0, 0), Uint8Array.of(0)],
        [Uint8Array.of(1, 0, 0, 0), Uint8Array.of(2, 0, 0, 0), Uint8Array.of(1)],
      ],
    );
    bytes[64 + 18] = 2; // only B can be null
    expect(readDbf(bytes).records.map(({ attributes }) => attributes)).toEqual([
      { A: 1, B: 2 },
      { A: 1, B: null },
    ]);
  });

  it("are written as fields that every program reads", () => {
    const { fields, rows } = read("calls.dbf", { fpt: file("calls.fpt") });
    const reasons = new Set<string>();
    const { dbf: bytes } = writeDbf(
      { fields, records: rows.map((attributes) => ({ attributes })) },
      { onReport: ({ reason }) => reasons.add(reason) },
    );
    const again = readDbf(bytes, { cpg: "utf-8" });
    expect(again.fields.map(({ type }) => type).join("")).toBe("NNCCCC");
    expect(again.records[0]?.attributes).toEqual({
      ...rows[0],
      NOTES: String(rows[0]?.["NOTES"]).trimEnd(),
    });
    expect([...reasons].filter((reason) => reason !== "cutText")).toEqual([]);
  });
});

it("says that it does not read tables of dBase 7", () => {
  expect(() => read("dbase_8c.dbf")).toThrow(
    expect.objectContaining({ reason: "wrongFormat", message: expect.stringMatching(/dBase 7/) }),
  );
});
