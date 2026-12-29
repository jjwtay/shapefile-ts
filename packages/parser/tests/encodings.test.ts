import { describe, expect, it } from "vitest";

import { readDbf, type ReadDbfOptions, type ShapefileReport } from "../src/index.js";
import { dbf, latin, utf8 } from "./support/build-dbf.js";

/** The text of a file with one value, its encoding, and what was reported. */
function read(value: Uint8Array, options: ReadDbfOptions = {}, language = 0) {
  const reasons: ShapefileReport["reason"][] = [];
  const { encoding, records } = readDbf(dbf([["A", "C", 20]], [[value]], { language }), {
    ...options,
    onReport: ({ reason }) => reasons.push(reason),
  });
  return { text: records[0]?.attributes["A"], encoding, reasons };
}

const E_ACUTE = latin("caf\u00e9");

describe("the encoding", () => {
  it("is that of the .cpg", () => {
    expect(read(E_ACUTE, { cpg: "1252" })).toEqual({
      text: "café",
      encoding: "windows-1252",
      reasons: [],
    });
    expect(read(utf8("café"), { cpg: utf8("UTF-8\r\n") }).text).toBe("café");
  });

  it("is that of the option before that of the .cpg", () => {
    expect(read(E_ACUTE, { encoding: "iso-8859-1", cpg: "UTF-8" }).text).toBe("café");
  });

  it("is that of the header without a .cpg", () => {
    expect(read(Uint8Array.of(0x82), {}, 1)).toEqual({ text: "é", encoding: "cp437", reasons: [] });
    expect(read(Uint8Array.of(0xe9), { cpg: "1252" }, 1).text).toBe("é");
    expect(read(Uint8Array.of(0xef), {}, 201).text).toBe("п");
  });

  it.each([0, 87, 255])("is UTF-8 or Windows-1252 when nothing says: %i in the header", (n) => {
    expect(read(utf8("café"), {}, n)).toEqual({
      text: "café",
      encoding: "utf-8",
      reasons: ["guessedEncoding"],
    });
    expect(read(E_ACUTE, {}, n)).toEqual({
      text: "café",
      encoding: "windows-1252",
      reasons: ["guessedEncoding"],
    });
    expect(read(utf8("cafe"), {}, n).reasons).toEqual([]);
  });

  it("is guessed as UTF-8 when a value was cut within a character", () => {
    const cut = utf8("aaaaaaaaaaaaaaaaaaaé").subarray(0, 20);
    expect(read(cut)).toMatchObject({ encoding: "utf-8", text: "a".repeat(19) });
  });

  it("that does not exist is an error, or guessed", () => {
    expect(() => read(E_ACUTE, { cpg: "Klingon" })).toThrow(/Klingon/);
    expect(read(E_ACUTE, { cpg: "Klingon", errors: "report" })).toEqual({
      text: "café",
      encoding: "windows-1252",
      reasons: ["unknownEncoding", "guessedEncoding"],
    });
    expect(read(E_ACUTE, { cpg: "" }).encoding).toBe("windows-1252");
  });

  it("is that of the names of the fields too", () => {
    const file = dbf([["größe", "C", 3]], [["x"]]);
    expect(readDbf(file, { cpg: "UTF-8" }).fields[0]?.name).toBe("größe");
  });
});

/** Text as bytes in an encoding with one byte for each character. */
function bytesIn(encoding: string, text: string): Uint8Array {
  const decoder = new TextDecoder(encoding);
  const characters = Array.from({ length: 256 }, (_, byte) => decoder.decode(Uint8Array.of(byte)));
  return Uint8Array.from(text, (character) => {
    const byte = characters.indexOf(character);
    if (byte === -1) {
      throw new Error(`${encoding} does not have ${character}`);
    }
    return byte;
  });
}

/** What a table with these values is read as, when nothing says which encoding it has. */
function guess(encoding: string, texts: readonly string[], options: ReadDbfOptions = {}) {
  const reports: ShapefileReport[] = [];
  const file = dbf(
    [["NAME", "C", 60]],
    texts.map((text) => [bytesIn(encoding, text)]),
  );
  const table = readDbf(file, { ...options, onReport: (report) => reports.push(report) });
  return {
    texts: table.records.map(({ attributes }) => attributes["NAME"]),
    encoding: table.encoding,
    reports: reports.map(({ reason, message }) => `${reason}: ${message}`),
  };
}

const RUSSIAN = ["Москва", "Нижний Новгород", "Санкт-Петербург", "Ростов-на-Дону"];
const GREEK = ["Αθήνα", "Θεσσαλονίκη", "Πάτρα", "Ηράκλειο"];

describe("the alphabet, when nothing says which encoding the text has", () => {
  it.each([
    ["windows-1251", RUSSIAN],
    ["ibm866", RUSSIAN],
    ["koi8-r", RUSSIAN],
    ["windows-1251", RUSSIAN.map((text) => text.toUpperCase())],
    ["windows-1251", ["Київ", "Запоріжжя", "Івано-Франківськ", "Чернігів"]],
    ["windows-1251", ["Београд", "Нови Сад", "Крагујевац"]],
    ["windows-1253", GREEK],
  ])("is seen in %s: %j", (encoding, texts) => {
    expect(guess(encoding, texts)).toEqual({
      texts,
      encoding,
      reports: [
        `guessedEncoding: Nothing says which encoding the text has. It is read as ${encoding}`,
      ],
    });
  });

  it("is seen between Latin text, numbers, abbreviations and quotes", () => {
    const texts = ["ул. Ленина, д. 5", "Main Street 12", "ООО «Вектор» № 7", "M-10", "пос. Мирный"];
    expect(guess("windows-1251", texts)).toMatchObject({ texts, encoding: "windows-1251" });
  });

  it.each([
    ["German", ["Zürich", "Köln", "Österreich", "Straße", "Übersee"]],
    ["French", ["Orléans", "à côté", "Forêt", "Évêché", "ÎLE-DE-FRANCE", "Hôtel « Été »"]],
    ["Icelandic", ["Þórshöfn", "Ísafjörður", "Siglufjörður", "Æðey"]],
    ["Portuguese", ["São Paulo", "Conceição", "MARANHÃO", "Goiás"]],
    ["one word", ["ÄÖÜ", "ÄÖÜ", "ÄÖÜ"]],
  ])("is Latin in Windows-1252: %s", (_, texts) => {
    expect(guess("windows-1252", texts)).toMatchObject({ texts, encoding: "windows-1252" });
  });

  it.each([
    ["windows-1250", ["Łódź", "Kraków", "Wrocław", "Gdańsk"]],
    ["windows-1254", ["İstanbul", "Muğla", "Şanlıurfa", "Eskişehir"]],
    ["windows-1255", ["ירושלים", "תל אביב", "חיפה", "באר שבע", "אשדוד", "נתניה"]],
    ["windows-1256", ["القاهرة", "الرياض", "بغداد", "دمشق"]],
  ])("is not taken for another one, so nothing changes: %s", (encoding, texts) => {
    expect(guess(encoding, texts).encoding).toBe("windows-1252");
  });

  it("does not matter when the encoding is named", () => {
    expect(guess("windows-1251", RUSSIAN, { encoding: "windows-1252" }).texts[0]).toBe("Ìîñêâà");
    expect(guess("windows-1251", RUSSIAN, { cpg: "1252" })).toMatchObject({
      encoding: "windows-1252",
      reports: [],
    });
  });

  it("is seen in the names of the fields", () => {
    const names = ["ГОРОД", "РЕГИОН", "УЛИЦА"];
    // The names are written as UTF-8 by the helper, so the bytes are put in afterwards.
    const file = dbf(
      names.map((_, i) => [`F${i}`, "C", 5]),
      [["a", "b", "c"]],
    );
    names.forEach((name, i) => file.set(bytesIn("windows-1251", name), 32 + 32 * i));
    expect(readDbf(file).fields.map(({ name }) => name)).toEqual(names);
  });
});

describe("the names in a .cpg", () => {
  it.each([
    ["UTF-8", "utf-8"],
    ["utf8", "utf-8"],
    ["65001", "utf-8"],
    ["1251", "windows-1251"],
    ["ANSI 1251", "windows-1251"],
    ["CP1250", "windows-1250"],
    ["windows-1252", "windows-1252"],
    ["88591", "windows-1252"],
    ["8859-2", "iso-8859-2"],
    ["ISO 8859-15", "iso-8859-15"],
    ["ISO88592", "iso-8859-2"],
    ["OEM 850", "cp850"],
    ["437", "cp437"],
    ["866", "ibm866"],
    ["874", "windows-874"],
    ["932", "shift_jis"],
    ["936", "gbk"],
    ["949", "euc-kr"],
    ["950", "big5"],
    ["Big5", "big5"],
    ["GB18030", "gb18030"],
    ["LDID/87", "windows-1252"],
    ["LDID/2", "cp850"],
  ])("%s is %s", (name, encoding) => {
    expect(read(utf8("a"), { cpg: name })).toMatchObject({ encoding, reasons: [] });
  });
});

it.each([
  ["cp437", 0x9b, "¢"],
  ["cp850", 0x9b, "ø"],
  ["cp852", 0x88, "ł"],
  ["cp737", 0x80, "Α"],
  ["cp857", 0x8d, "ı"],
  ["cp858", 0xd5, "€"],
  ["cp865", 0x9d, "Ø"],
])("reads %s, which TextDecoder does not have", (encoding, byte, character) => {
  expect(read(Uint8Array.of(0x61, byte, 0xff), { encoding }).text).toMatch(`a${character}`);
});
