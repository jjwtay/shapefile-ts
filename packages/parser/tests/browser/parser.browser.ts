/** What differs in a browser: `File`, `fetch`, and its own `TextDecoder`. */
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
import { expect, it } from "vitest";

import {
  openShapefile,
  openShapefiles,
  readDbf,
  readShapefiles,
  writeShapefiles,
} from "../../src/index.js";
import { TABLES } from "../../../../scripts/fixtures/tables.js";
import { httpRange } from "../support/http-range.js";
import { all } from "../support/counted.js";

const NAME = "ne_110m_populated_places_simple";
/** Zürich, Bern and others: the answer of GDAL. */
const BOX = [5, 45, 12, 50] as const;
const NUMBERS = [3, 5, 27, 187];

const bytesOf = async (path: string) =>
  new Uint8Array(await (await fetch(new URL(path, location.origin))).arrayBuffer());
const url = (extension: string) => new URL(`/ranges/${NAME}.${extension}`, location.origin);
const numbersOf = (records: readonly { readonly number: number }[]) =>
  records.map(({ number }) => number);

it("reads a zip", async () => {
  const [places] = await readShapefiles(await bytesOf(`/ranges/${NAME}.zip`), {
    zip: fflateAdapter,
  });
  expect(places?.records).toHaveLength(243);
  expect(places?.records[0]?.attributes["name"]).toBe("Vatican City");
});

it("writes a zip of what it read", async () => {
  const zip = fflateAdapter;
  const read = await readShapefiles(await bytesOf(`/ranges/${NAME}.zip`), { zip });
  const [again] = await readShapefiles(await writeShapefiles(read, { zip }), { zip });
  expect(again?.records).toEqual(read[0]?.records);
});

it("reads parts of files that were dropped on the page", async () => {
  const files = await Promise.all(
    ["shp", "shx", "dbf", "cpg", "prj", "qix"].map(
      async (extension) =>
        new File([await (await fetch(url(extension))).blob()], `${NAME}.${extension}`),
    ),
  );
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  const [places] = await openShapefiles(transfer.files);
  expect(places?.count).toBe(243);
  expect(numbersOf(places ? await all(places.records({ box: BOX })) : [])).toEqual(NUMBERS);
});

it("reads parts with range requests", async () => {
  const places = await openShapefile({
    shp: httpRange(url("shp")),
    shx: httpRange(url("shx")),
    dbf: httpRange(url("dbf")),
    cpg: httpRange(url("cpg")),
    qix: httpRange(url("qix")),
  });
  expect(numbersOf(await all(places.records({ box: BOX })))).toEqual(NUMBERS);
  const controller = new AbortController();
  controller.abort();
  await expect(places.record(1, { signal: controller.signal })).rejects.toThrow(
    expect.objectContaining({ name: "AbortError" }),
  );
});

it.each(TABLES)("reads text in $encoding", async ({ encoding, text }) => {
  const { records } = readDbf(await bytesOf(`/ranges/${encoding}.dbf`), {
    cpg: encoding,
    inexactIntegers: "round",
  });
  expect(records[0]?.attributes["name"]).toBe(text);
});
