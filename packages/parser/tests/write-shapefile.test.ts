import { readFileSync } from "node:fs";

import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
import { unzipitAdapter } from "@shapefile-ts/zip-adapter-unzipit";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  openShapefile,
  readShapefile,
  readShapefiles,
  type Shapefile,
  type ShapefileInput,
  type ShapefileReport,
  type WritableZipAdapter,
  writeShapefile,
  writeShapefiles,
} from "../src/index.js";
import { all } from "./support/counted.js";

const POINT = { type: "point", x: 1, y: 2 } as const;
const zip = fflateAdapter;
const zipped = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../zip-adapter-testing/fixtures/${name}.zip`, import.meta.url)),
  );

describe("writeShapefile", () => {
  it("writes every file of the set", async () => {
    const { files, renamed } = writeShapefile({
      prj: "WKT",
      records: [
        { shape: POINT, attributes: { NAME: "Bern", POP: 134290 } },
        { shape: null, attributes: { NAME: "nowhere" } },
      ],
    });
    expect(Object.keys(files).toSorted()).toEqual(["cpg", "dbf", "prj", "shp", "shx"]);
    expect(renamed).toEqual([]);
    const read = readShapefile(files);
    expect(read).toMatchObject({ type: "point", prj: "WKT", encoding: "utf-8" });
    expect(read.records).toEqual([
      { number: 1, shape: POINT, attributes: { NAME: "Bern", POP: 134290 } },
      { number: 2, shape: null, attributes: { NAME: "nowhere", POP: null } },
    ]);
    const open = await openShapefile(files, {
      onReport: ({ message }) => expect.unreachable(message),
    });
    expect(await all(open.records())).toEqual(read.records);
  });

  it("takes what was read", () => {
    expectTypeOf<Shapefile>().toExtend<ShapefileInput>();
  });

  it("writes a table alone when there are no shapes", () => {
    const { files } = writeShapefile({ records: [{ attributes: { A: 1 } }] });
    expect(Object.keys(files).toSorted()).toEqual(["cpg", "dbf"]);
    const empty = writeShapefile({ type: "point", records: [{ attributes: { A: 1 } }] });
    expect(readShapefile(empty.files)).toMatchObject({ type: "point", records: [{ shape: null }] });
  });

  it("numbers records in their order, also when some were left out", () => {
    const records = [
      { number: 3, shape: POINT, attributes: { A: 1 } },
      { number: 7, shape: POINT, attributes: { A: 2 } },
    ];
    const { files } = writeShapefile({ records });
    expect(readShapefile(files).records.map(({ number }) => number)).toEqual([1, 2]);
  });
});

describe("writeShapefiles", () => {
  it.each([
    "cb_2023_us_state_20m",
    "ne_110m_admin_0_countries",
    "ne_110m_coastline",
    "ne_110m_populated_places_simple",
  ])("writes a zip of what it read, and nothing changes: %s", async (name) => {
    const first = await readShapefiles(zipped(name), { zip });
    const reports: ShapefileReport[] = [];
    const written = await writeShapefiles(first, { zip, onReport: (r) => reports.push(r) });
    const second = await readShapefiles(written, {
      zip,
      onReport: ({ message }) => expect.unreachable(message),
    });
    const content = ({ path, type, prj, fields, files, records }: (typeof first)[number]) => ({
      path,
      type,
      prj,
      fields,
      records,
      files: files.map((file) => file.path).toSorted(),
    });
    expect(second.map(content)).toEqual(first.map(content));
    expect(reports).toEqual([]);
  });

  it("puts several shapefiles into one zip, in folders", async () => {
    const written = await writeShapefiles(
      [
        { path: "data/a", records: [{ shape: POINT }] },
        { path: "b", records: [{ attributes: { A: 1 } }] },
      ],
      { zip },
    );
    const paths = (await zip.read(written)).map(({ path }) => path);
    expect(paths).toEqual([
      "data/a.shp",
      "data/a.shx",
      "data/a.dbf",
      "data/a.cpg",
      "b.dbf",
      "b.cpg",
    ]);
  });

  it("leaves out an index of what was read, which would not fit", async () => {
    const reports: ShapefileReport[] = [];
    const files = ["a.qix", "a.sbn", "a.shp.xml", "a.shx"].map((path) => ({
      path,
      bytes: async () => new Uint8Array(1),
    }));
    const written = await writeShapefiles([{ path: "a", records: [{ shape: POINT }], files }], {
      zip,
      onReport: (report) => reports.push(report),
    });
    const paths = (await zip.read(written)).map(({ path }) => path);
    expect(paths).toEqual(["a.shp", "a.shx", "a.dbf", "a.cpg", "a.shp.xml"]);
    expect(reports).toMatchObject([
      { reason: "addedField", path: "a.dbf" },
      { reason: "leftOutIndex", path: "a.qix" },
      { reason: "leftOutIndex", path: "a.sbn" },
    ]);
  });

  it("needs an adapter that writes, and different names", async () => {
    // As from JavaScript, where nothing checks the types.
    const readOnly = unzipitAdapter as WritableZipAdapter;
    const one = { path: "a", records: [{ shape: POINT }] };
    await expect(writeShapefiles([one], { zip: readOnly })).rejects.toThrow(/write/);
    await expect(writeShapefiles([one, { ...one, path: "A" }], { zip })).rejects.toThrow(/A/);
    const files = [{ path: "readme.txt", bytes: async () => new Uint8Array(1) }];
    const both = [
      { ...one, files },
      { ...one, path: "b", files },
    ];
    await expect(writeShapefiles(both, { zip })).rejects.toThrow(/readme/);
  });

  it("says in which file an error is", async () => {
    const records = [{ shape: { ...POINT, x: NaN } }];
    await expect(writeShapefiles([{ path: "x/a", records }], { zip })).rejects.toMatchObject({
      path: "x/a.shp",
      record: 1,
    });
  });
});
