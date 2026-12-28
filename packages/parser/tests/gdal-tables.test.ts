import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TABLES } from "../../../scripts/fixtures/tables.js";
import { readDbf, type ShapefileReport } from "../src/index.js";

const bytesOf = (file: string) => readFileSync(new URL(`./fixtures/dbf/${file}`, import.meta.url));

describe("the tables that GDAL writes", () => {
  it.each(TABLES)("are read in $encoding", ({ encoding, text }) => {
    const reports: ShapefileReport[] = [];
    const { records, fields } = readDbf(bytesOf(`${encoding}.dbf`), {
      cpg: bytesOf(`${encoding}.cpg`),
      inexactIntegers: "bigint",
      onReport: (report) => reports.push(report),
    });
    expect(fields.map(({ type }) => type).join("")).toBe("CNNNDLC");
    expect(records.map(({ attributes }) => attributes)).toEqual([
      {
        name: text,
        count: -12,
        large: 9007199254740993n,
        area: 1234.5,
        day: "2026-12-28",
        open: true,
        empty: null,
      },
      {
        name: `${text} ${text}`,
        count: 7,
        large: 12n,
        area: -0.125,
        day: "1901-01-02",
        open: false,
        empty: null,
      },
      { name: null, count: null, large: null, area: null, day: null, open: null, empty: null },
    ]);
    expect(reports).toEqual([]);
  });
});
