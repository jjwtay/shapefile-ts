import type {
  WritableZipAdapter as KmlWritableZipAdapter,
  ZipAdapter as KmlZipAdapter,
} from "@kml-ts/parser";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  readShapefiles,
  ShapefileError,
  type ShapefileReport,
  type SourceFile,
  type WritableZipAdapter,
  type ZipAdapter,
} from "../src/index.js";
import { dbf, utf8 } from "./support/build-dbf.js";
import { content, shp } from "./support/build-shp.js";

const SHP = shp(1, [content(["int", [1]], ["double", [1, 2]])]);
const table = (name: string) => dbf([["NAME", "C", 5]], [[name]]);
const file = (path: string, bytes: Uint8Array = SHP): SourceFile => ({ path, bytes });

/** An adapter for "archives" that begin as zips do, and have these files. */
const zipOf = (...files: { path: string; bytes: Uint8Array }[]): ZipAdapter => ({
  read: async () =>
    files.map(({ path, bytes }) => ({
      path,
      bytes: async ({ maxBytes = Infinity } = {}) => {
        if (bytes.length > maxBytes) {
          throw new RangeError(`${path} has more than ${maxBytes} bytes`);
        }
        return bytes;
      },
    })),
});
const ZIP = utf8("PK\u0003\u0004 an archive");

describe("readShapefiles", () => {
  it("finds the files that belong together", async () => {
    const read = await readShapefiles([
      file("readme.txt"),
      file("roads.dbf", table("road")),
      file("data/lakes.shp"),
      file("roads.shp"),
      file("data/lakes.dbf", table("lake")),
      file("roads.prj", utf8("WKT")),
    ]);
    expect(
      read.map(({ name, path, prj, records }) => [name, path, prj, records[0]?.attributes]),
    ).toEqual([
      ["roads", "roads", "WKT", { NAME: "road" }],
      ["lakes", "data/lakes", undefined, { NAME: "lake" }],
    ]);
  });

  it("does not mind upper case", async () => {
    const [read, ...others] = await readShapefiles([
      file("ROADS.SHP"),
      file("roads.Dbf", table("road")),
    ]);
    expect(others).toEqual([]);
    expect(read).toMatchObject({ name: "ROADS", records: [{ attributes: { NAME: "road" } }] });
  });

  it("gives the other files of the set, and reads them only when asked", async () => {
    let reads = 0;
    const bytes = async () => {
      reads += 1;
      return utf8("<metadata/>");
    };
    const [read] = await readShapefiles([
      file("a.shp"),
      { path: "a.shp.xml", bytes },
      { path: "A.shx", bytes },
      file("ab.txt"),
    ]);
    expect(read?.files.map(({ path }) => path)).toEqual(["a.shp.xml", "A.shx"]);
    expect(reads).toBe(0);
    expect(await read?.files[0]?.bytes()).toEqual(utf8("<metadata/>"));
  });

  it("gives a file to the longest name that it has", async () => {
    const read = await readShapefiles([
      file("a.shp"),
      file("a.b.shp"),
      file("a.b.prj", utf8("B")),
      file("a.prj", utf8("A")),
    ]);
    expect(read.map(({ name, prj }) => [name, prj])).toEqual([
      ["a", "A"],
      ["a.b", "B"],
    ]);
  });

  it("reads a table without shapes", async () => {
    expect(await readShapefiles([file("codes.dbf", table("x"))])).toMatchObject([
      { name: "codes", type: null, records: [{ shape: null, attributes: { NAME: "x" } }] },
    ]);
  });

  it("takes the files of a web page", async () => {
    const files = [new File([SHP.slice()], "a.shp"), new File([table("x").slice()], "a.dbf")];
    expect(await readShapefiles(files)).toMatchObject([
      { name: "a", records: [{ attributes: { NAME: "x" } }] },
    ]);
  });

  it("gives nothing for no shapefiles", async () => {
    expect(await readShapefiles([])).toEqual([]);
    expect(await readShapefiles([file("readme.txt")])).toEqual([]);
  });

  it("takes the options of readShapefile", async () => {
    const [read] = await readShapefiles([file("a.shp"), file("a.prj", utf8("P"))], {
      projectFrom: (prj) => (prj === "P" ? (x, y) => [x + 1, y] : undefined),
    });
    expect(read?.box).toEqual([2, 2, 2, 2]);
  });
});

describe("a zip", () => {
  it("is read with the adapter, without what macOS adds", async () => {
    const zip = zipOf(
      { path: "__MACOSX/data/._a.shp", bytes: utf8("x") },
      { path: "data/._a.dbf", bytes: utf8("x") },
      { path: "data/a.shp", bytes: SHP },
      { path: "data/a.dbf", bytes: table("x") },
    );
    for (const data of [ZIP, ZIP.slice().buffer]) {
      expect(await readShapefiles(data, { zip })).toMatchObject([
        { name: "a", path: "data/a", records: [{ attributes: { NAME: "x" } }] },
      ]);
    }
  });

  it("needs an adapter", async () => {
    await expect(readShapefiles(ZIP)).rejects.toThrow(/@shapefile-ts\/zip-adapter-/);
  });

  it("has files of at most maxBytes, also when the adapter does not look", async () => {
    const files = [{ path: "a.shp", bytes: SHP }];
    await expect(readShapefiles(ZIP, { zip: zipOf(...files), maxBytes: 100 })).rejects.toThrow(
      RangeError,
    );
    const careless: ZipAdapter = { read: async () => [{ path: "a.shp", bytes: async () => SHP }] };
    await expect(readShapefiles(ZIP, { zip: careless, maxBytes: 100 })).rejects.toThrow(RangeError);
    expect(await readShapefiles(ZIP, { zip: careless, maxBytes: SHP.length })).toHaveLength(1);
  });

  it("is not the same as the bytes of a .shp", async () => {
    await expect(readShapefiles(SHP, { zip: zipOf() })).rejects.toThrow(/list of files/);
  });
});

describe("errors", () => {
  const files = [file("data/bad.shp", new Uint8Array(100)), file("good.shp")];

  it("say in which file they are", async () => {
    await expect(readShapefiles(files)).rejects.toThrow(ShapefileError);
    await expect(readShapefiles(files)).rejects.toMatchObject({ path: "data/bad.shp" });
  });

  it("leave out a shapefile that cannot be read, with errors: report", async () => {
    const reports: ShapefileReport[] = [];
    const read = await readShapefiles(files, {
      errors: "report",
      onReport: (report) => reports.push(report),
    });
    expect(read.map(({ name }) => name)).toEqual(["good"]);
    expect(reports).toMatchObject([{ reason: "wrongFormat", path: "data/bad.shp" }]);
  });
});

it("has the ZipAdapter of @kml-ts/parser, so that one adapter works for both", () => {
  expectTypeOf<ZipAdapter>().toExtend<KmlZipAdapter>();
  expectTypeOf<KmlZipAdapter>().toExtend<ZipAdapter>();
  expectTypeOf<WritableZipAdapter>().toExtend<KmlWritableZipAdapter>();
  expectTypeOf<KmlWritableZipAdapter>().toExtend<WritableZipAdapter>();
});
