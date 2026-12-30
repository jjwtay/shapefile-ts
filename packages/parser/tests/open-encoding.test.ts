import { describe, expect, it } from "vitest";

import {
  openShapefile,
  type OpenShapefileOptions,
  readDbf,
  type ShapefileReport,
} from "../src/index.js";
import { type BrokenDbf, bytesIn, dbf, utf8 } from "./support/build-dbf.js";
import { all, counted } from "./support/counted.js";

const RUSSIAN = ["Москва", "Нижний Новгород", "Санкт-Петербург", "Ростов-на-Дону"];
const GREEK = ["Αθήνα", "Θεσσαλονίκη", "Πάτρα", "Ηράκλειο"];
const WIDTH = 60;
/** How much of the file is read to open it, when nothing names the encoding. */
const START_BYTES = 65_536;

const cyrillic = RUSSIAN.map((text) => bytesIn("windows-1251", text));

/** A table with one field. */
const table = (values: readonly Uint8Array[], broken?: BrokenDbf) =>
  dbf(
    [["NAME", "C", WIDTH]],
    values.map((value) => [value]),
    broken,
  );

/** A `.dbt` of dBase III: a block of 512 bytes, and a memo that ends with a mark. */
const RUSSIAN_MEMO = Uint8Array.of(
  ...new Uint8Array(512),
  ...bytesIn("windows-1251", "Москва"),
  0x1a,
  0x1a,
);

/** What a memo in Russian is read as, in a table with these names. */
async function memoBeside(names: readonly Uint8Array[]) {
  const file = dbf(
    [
      ["NAME", "C", WIDTH],
      ["TEXT", "M", 10],
    ],
    names.map((name) => [name, "1"]),
  );
  const opened = await openShapefile({ dbf: file, dbt: RUSSIAN_MEMO });
  return (await opened.record(1))?.attributes["TEXT"];
}

/** So many values, with these again and again. */
const repeated = (values: readonly Uint8Array[], count: number) =>
  Array.from({ length: count }, (_, i) => values[i % values.length] ?? new Uint8Array(0));

/** Opens a table, and keeps what was reported and asked for. */
async function open(file: Uint8Array, options: OpenShapefileOptions = {}, cpg?: string) {
  const reports: string[] = [];
  const { read, asked } = counted(file);
  const onReport = ({ reason, message }: ShapefileReport) => reports.push(`${reason}: ${message}`);
  const opened = await openShapefile(
    { dbf: read, ...(cpg !== undefined && { cpg: utf8(cpg) }) },
    { ...options, onReport },
  );
  const toOpen = { ...asked };
  const texts = async () =>
    (await all(opened.records())).map(({ attributes }) => attributes["NAME"]);
  return { opened, reports, toOpen, texts };
}

const readAs = (encoding: string) =>
  `guessedEncoding: Nothing says which encoding the text has. It is read as ${encoding}`;
const EACH_VALUE =
  "guessedEncoding: Nothing says which encoding the text has. Each value is read as utf-8 or windows-1252";

describe("the alphabet of an open file, when nothing says which encoding the text has", () => {
  it.each([
    ["windows-1251", RUSSIAN],
    ["ibm866", RUSSIAN],
    ["koi8-r", RUSSIAN],
    ["windows-1253", GREEK],
  ])("is seen in %s, as with readDbf", async (encoding, texts) => {
    const file = table(texts.map((text) => bytesIn(encoding, text)));
    const found = await open(file);
    expect(found.opened.encoding).toBe(encoding);
    expect(found.reports).toEqual([readAs(encoding)]);
    expect(await found.texts()).toEqual(texts);
    expect(found.reports).toHaveLength(1);
    expect(readDbf(file).encoding).toBe(encoding);
  });

  it("is that of the names of the fields too", async () => {
    const file = dbf(
      [
        ["F0", "C", WIDTH],
        ["F1", "N", 5],
      ],
      cyrillic.map((value) => [value, "1"]),
    );
    // The names are written as UTF-8 by the helper, so the bytes are put in afterwards.
    file.set(bytesIn("windows-1251", "ГОРОД"), 32);
    file.set(bytesIn("windows-1251", "ЖИТЕЛИ"), 64);
    const { opened } = await open(file);
    expect(opened.fields.map(({ name }) => name)).toEqual(["ГОРОД", "ЖИТЕЛИ"]);
    const { opened: one } = await open(file, { fields: ["ГОРОД"] });
    expect((await one.record(1))?.attributes).toEqual({ ГОРОД: "Москва" });
  });

  it("is that of the memos too, which are not looked at", async () => {
    expect(await memoBeside(cyrillic)).toBe("Москва");
    expect(await memoBeside([utf8("a"), utf8("b")])).toBe("Ìîñêâà");
  });

  it("is that of the whole file, also where the text is another", async () => {
    // As UTF-8 this is "é", and it is after what is read at first.
    const last = Uint8Array.of(0xc3, 0xa9);
    const { opened } = await open(table([...repeated(cyrillic, 2000), last]));
    expect((await opened.record(2001))?.attributes).toEqual({ NAME: "Г©" });
  });

  it("is looked for in the first 64 KB, without another request", async () => {
    const values = repeated(cyrillic, 5000);
    const named = await open(table(values, { language: 201 }));
    const guessed = await open(table(values));
    expect(guessed.opened.encoding).toBe("windows-1251");
    expect(guessed.toOpen.requests).toBe(named.toOpen.requests);
    expect(guessed.toOpen.bytes).toBe(32 + START_BYTES);
  });

  it("asks for nothing after the first 64 KB", async () => {
    const ends: number[] = [];
    const file = table(repeated(cyrillic, 5000));
    await openShapefile({
      dbf: async (offset, length) => {
        ends.push(offset + length);
        return file.slice(offset, offset + length);
      },
    });
    expect(Math.max(...ends)).toBe(START_BYTES);
  });

  it.each<[string, OpenShapefileOptions, string | undefined, number]>([
    ["the option", { encoding: "windows-1252" }, undefined, 0],
    ["the .cpg", {}, "1252", 0],
    ["the header", {}, undefined, 3],
  ])("is not looked for when %s names the encoding", async (_, options, cpg, language) => {
    const file = table(repeated(cyrillic, 100), { language });
    const { opened, reports, toOpen, texts } = await open(file, options, cpg);
    expect(opened.encoding).toBe("windows-1252");
    expect(toOpen.bytes).toBeLessThan(200);
    expect((await texts())[0]).toBe("Ìîñêâà");
    expect(reports).toEqual([]);
  });

  it("is looked for when there is no such encoding as the .cpg says", async () => {
    await expect(open(table(cyrillic), {}, "Klingon")).rejects.toThrow(/Klingon/);
    const { opened, reports } = await open(table(cyrillic), { errors: "report" }, "Klingon");
    expect(opened.encoding).toBe("windows-1251");
    expect(reports).toEqual([
      "unknownEncoding: There is no encoding Klingon",
      readAs("windows-1251"),
    ]);
  });

  it("is not seen when it only comes later, so that nothing changes", async () => {
    const file = table([...repeated([utf8("Main Street")], 2000), ...cyrillic]);
    const { opened, reports } = await open(file);
    expect(opened.encoding).toBeUndefined();
    expect(reports).toEqual([]);
    expect((await opened.record(2001))?.attributes).toEqual({ NAME: "Ìîñêâà" });
    expect(reports).toEqual([EACH_VALUE]);
    expect(readDbf(file).encoding).toBe("windows-1251");
  });

  it.each([
    ["UTF-8", RUSSIAN, utf8],
    ["Latin", ["Zürich", "Köln", "Österreich"], (text: string) => bytesIn("windows-1252", text)],
  ])("is not seen in %s", async (_, texts, encode) => {
    const found = await open(table(texts.map(encode)));
    expect(found.opened.encoding).toBeUndefined();
    expect(found.reports).toEqual([]);
    expect(await found.texts()).toEqual(texts);
    expect(found.reports).toEqual([EACH_VALUE]);
  });

  it("is only looked for in the rows that the header states and that are there", async () => {
    const few = await open(table([utf8("a"), ...cyrillic], { statedRows: 1 }));
    expect(few.opened.encoding).toBeUndefined();
    const many = await open(table(cyrillic, { statedRows: 1000 }));
    expect(many.opened.encoding).toBe("windows-1251");
    const none = await open(table([]));
    expect(none.opened.encoding).toBeUndefined();
  });
});
