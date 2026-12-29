import { describe, expect, expectTypeOf, it } from "vitest";

import {
  type Attributes,
  type OpenShapefileOptions,
  openShapefile,
  openShapefiles,
  type RangeSource,
  type ReadRange,
  readShapefile,
  ShapefileError,
  type ShapefileRecord,
  type ShapefileReport,
  type ShpRecord,
} from "../src/index.js";
import { dbf } from "./support/build-dbf.js";
import { qix, shxOf } from "./support/build-index.js";
import { content, poly, shp } from "./support/build-shp.js";
import { all, counted } from "./support/counted.js";

const point = (x: number, y: number) => content(["int", [1]], ["double", [x, y]]);
const names = (...values: string[]) =>
  dbf(
    [
      ["NAME", "C", 5],
      ["SIZE", "N", 5],
    ],
    values.map((value, i) => [value, String(i)]),
  );
const SHP = shp(1, [point(1, 1), point(2, 2), point(3, 3), content(["int", [0]])]);
const FILES = { shp: SHP, shx: shxOf(SHP), dbf: names("a", "b", "c", "d") };

/** Options that keep the reasons and files of the reports. */
function reported(options: OpenShapefileOptions = {}) {
  const reasons: string[][] = [];
  const onReport = ({ reason, file }: ShapefileReport) => reasons.push([reason, file]);
  return { reasons, options: { ...options, onReport } };
}

const numbersOf = (records: readonly { readonly number: number }[]) =>
  records.map(({ number }) => number);

type Named = { readonly NAME: string };
const isAttributes = (attributes: Attributes): attributes is Named => attributes["NAME"] !== "b";

const corners = (i: number) => [i, 0, i, 1, i + 0.5, 1, i + 0.5, 0];
const leaf = (from: number, to: number) => ({
  box: [from, 0, to, 1] as const,
  ids: Array.from({ length: to - from }, (_, i) => from + i),
});
/** A polygon with one ring of {@link corners}, and the box around it. */
function boxed(ring: readonly number[], i: number) {
  const record = poly(5, [ring]);
  for (const [at, value] of [i, 0, i + 0.5, 1].entries()) {
    new DataView(record.buffer, record.byteOffset).setFloat64(4 + 8 * at, value, true);
  }
  return record;
}
const missing = async () => Promise.reject(new Error("404"));

describe("openShapefile", () => {
  it.each<[string, (bytes: Uint8Array) => RangeSource]>([
    ["bytes", (bytes) => bytes],
    ["an ArrayBuffer", (bytes) => bytes.slice().buffer],
    ["a Blob", (bytes) => new Blob([bytes.slice()])],
    ["a function", (bytes) => counted(bytes).read],
  ])("reads the same as readShapefile from %s", async (_, sourceOf) => {
    const prj = new TextEncoder().encode("WKT");
    const cpg = new TextEncoder().encode("UTF-8");
    const { reasons, options } = reported();
    const open = await openShapefile(
      {
        shp: sourceOf(FILES.shp),
        shx: sourceOf(FILES.shx),
        dbf: sourceOf(FILES.dbf),
        prj: sourceOf(prj),
        cpg: sourceOf(cpg),
      },
      options,
    );
    const { records, ...rest } = readShapefile({ shp: SHP, dbf: FILES.dbf, prj, cpg });
    expect(open).toMatchObject({ ...rest, count: 4 });
    expect(await all(open.records())).toEqual(records);
    expect(reasons).toEqual([]);
  });

  it("reads one record by its number", async () => {
    const open = await openShapefile(FILES);
    expect(await open.record(2)).toEqual({
      number: 2,
      shape: { type: "point", x: 2, y: 2 },
      attributes: { NAME: "b", SIZE: 1 },
    });
    expect((await open.record(4))?.shape).toBeNull();
    expect(await open.record(5)).toBeUndefined();
    expect(await open.record(0)).toBeUndefined();
  });

  it("reads records in the order that is asked for", async () => {
    const open = await openShapefile(FILES);
    expect(numbersOf(await all(open.records({ numbers: [3, 1, 3] })))).toEqual([3, 1, 3]);
    expect(await all(open.records({ numbers: [] }))).toEqual([]);
    await expect(all(open.records({ numbers: [1, 5] }))).rejects.toThrow(RangeError);
    await expect(all(open.records({ numbers: [1.5] }))).rejects.toThrow(RangeError);
  });

  it("can be read several times, and at the same time", async () => {
    const open = await openShapefile(FILES);
    const both = await Promise.all([all(open.records()), all(open.records())]);
    expect(both.map(numbersOf)).toEqual([
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ]);
  });

  it("reads a .shp or a .dbf alone", async () => {
    const shapes = await openShapefile({ shp: SHP, shx: FILES.shx });
    expect((await shapes.record(1))?.attributes).toEqual({});
    const table = await openShapefile({ dbf: FILES.dbf });
    expect(table).toMatchObject({ count: 4, type: null, box: null });
    expect(await table.record(1)).toMatchObject({ shape: null, attributes: { NAME: "a" } });
    expect(await all(table.records({ box: [0, 0, 9, 9] }))).toEqual([]);
    await expect(openShapefile({})).rejects.toThrow(/\.shp or a \.dbf/);
  });

  it("leaves out deleted rows with their shape, or marks them", async () => {
    const table = dbf([["NAME", "C", 5]], [["a"], ["b"], ["c"], ["d"]], { deleted: [1] });
    const open = await openShapefile({ ...FILES, dbf: table });
    expect(numbersOf(await all(open.records()))).toEqual([1, 3, 4]);
    expect(await open.record(2)).toBeUndefined();
    const marked = await openShapefile({ ...FILES, dbf: table }, { deleted: "mark" });
    expect(await marked.record(2)).toMatchObject({ deleted: true, shape: { x: 2 } });
  });

  it("reports another number of rows than shapes", async () => {
    const { reasons, options } = reported();
    const open = await openShapefile({ ...FILES, dbf: names("a", "b") }, options);
    expect(reasons).toEqual([["missingAttributes", "dbf"]]);
    expect(await open.record(3)).toMatchObject({
      shape: { x: 3 },
      attributes: { NAME: null, SIZE: null },
    });
    const more = await openShapefile({ ...FILES, dbf: names("a", "b", "c", "d", "e") }, options);
    expect(reasons[1]).toEqual(["missingShape", "shp"]);
    expect(await more.record(5)).toMatchObject({ shape: null, attributes: { NAME: "e" } });
  });

  it("gives only the fields that are asked for", async () => {
    const open = await openShapefile(FILES, { fields: ["SIZE"] });
    expect(open.fields.map(({ name }) => name)).toEqual(["SIZE"]);
    expect((await open.record(2))?.attributes).toEqual({ SIZE: 1 });
    expect((await (await openShapefile(FILES, { fields: [] })).record(2))?.attributes).toEqual({});
    await expect(openShapefile(FILES, { fields: ["NONE"] })).rejects.toThrow(/NONE/);
  });

  it("gives only the shapes, and reads nothing of the .dbf for them", async () => {
    const table = counted(
      dbf([["NAME", "C", 5]], [["a"], ["b"], ["c"], ["d"], ["e"]], { deleted: [1] }),
    );
    const open = await openShapefile({ ...FILES, dbf: table.read }, { isAttributes });
    const { requests } = table.asked;
    const records = await all(open.records({ attributes: false }));
    expect(records).toEqual([
      { number: 1, shape: { type: "point", x: 1, y: 1 } },
      // Its row is deleted, which only the .dbf says.
      { number: 2, shape: { type: "point", x: 2, y: 2 } },
      { number: 3, shape: { type: "point", x: 3, y: 3 } },
      { number: 4, shape: null },
      { number: 5, shape: null },
    ]);
    expect(numbersOf(await all(open.records({ attributes: false, box: [2, 2, 3, 3] })))).toEqual([
      2, 3,
    ]);
    expect(table.asked.requests).toBe(requests);
    expectTypeOf(records).toEqualTypeOf<ShpRecord[]>();
    expectTypeOf(await all(open.records({ attributes: true }))).toEqualTypeOf<
      ShapefileRecord<Named>[]
    >();
  });

  it("guesses the encoding of each value when nothing names it", async () => {
    const table = dbf(
      [["NAME", "C", 5]],
      [["abc"], [Uint8Array.of(0xe9)], [Uint8Array.of(0xc3, 0xa9)]],
    );
    const { reasons, options } = reported();
    const open = await openShapefile({ dbf: table }, options);
    expect(open.encoding).toBeUndefined();
    const records = await all(open.records());
    expect(records.map(({ attributes }) => attributes["NAME"])).toEqual(["abc", "é", "é"]);
    expect(reasons).toEqual([["guessedEncoding", "dbf"]]);
  });

  it("converts positions, and checks attributes", async () => {
    const open = await openShapefile(
      { ...FILES, prj: new TextEncoder().encode("TEN") },
      {
        isAttributes,
        errors: "report",
        projectFrom: (prj) => (prj === "TEN" ? (x, y) => [x * 10, y] : undefined),
      },
    );
    const records = await all(open.records({ box: [2, 2, 3, 3] }));
    expect(records.map(({ number, shape }) => [number, shape])).toEqual([
      [3, { type: "point", x: 30, y: 3 }],
    ]);
    expectTypeOf(records[0]?.attributes).toEqualTypeOf<Named | undefined>();
  });
});

describe("reading a part of a large file", () => {
  // Polygons of 400 positions in a row, each about 6 KB.
  const COUNT = 2000;
  const large = shp(
    5,
    Array.from({ length: COUNT }, (_, i) => {
      const ring = Array.from({ length: 100 }, () => corners(i)).flat();
      return boxed(ring, i);
    }),
  );
  const TREE = {
    box: [0, 0, COUNT, 1] as const,
    children: Array.from({ length: COUNT / 20 }, (_, i) => leaf(20 * i, 20 * i + 20)),
  };
  const open = (withTree = true) => {
    const files = {
      shp: counted(large),
      shx: counted(shxOf(large)),
      qix: counted(qix(COUNT, TREE)),
    };
    const { shp: shapes, shx, qix: tree } = files;
    const sources = { shp: shapes.read, shx: shx.read, ...(withTree && { qix: tree.read }) };
    const asked = () => Object.values(files).reduce((sum, file) => sum + file.asked.bytes, 0);
    return { files, asked, sources };
  };

  /** How many requests three records need that are 24 KB apart: each has about 6 KB. */
  const requestsWith = async (maxGap?: number) => {
    const { files, sources } = open();
    const requests = maxGap === undefined ? {} : { maxGap };
    const file = await openShapefile(sources, { requests });
    expect(await all(file.records({ numbers: [1, 6, 11] }))).toHaveLength(3);
    return files.shp.asked.requests - 1;
  };
  /** How many requests are made at the same time at most. */
  const mostWith = async (atOnce?: number) => {
    const { sources } = open();
    let [now, most] = [0, 0];
    const slow: ReadRange = async (...range) => {
      now += 1;
      most = Math.max(most, now);
      await new Promise((resolve) => setTimeout(resolve, 1));
      now -= 1;
      return sources.shp(...range);
    };
    const requests = atOnce === undefined ? {} : { atOnce };
    const file = await openShapefile({ ...sources, shp: slow }, { requests });
    await all(file.records({ numbers: Array.from({ length: 12 }, (_, i) => 1 + 100 * i) }));
    return most;
  };

  it("reads only the headers to open it", async () => {
    const { files, asked, sources } = open();
    expect((await openShapefile(sources)).count).toBe(COUNT);
    expect(asked()).toBeLessThan(500);
    expect(files.shp.asked.requests).toBe(1);
  });

  it("reads one record", async () => {
    const { asked, sources } = open();
    expect((await (await openShapefile(sources)).record(1500))?.shape).toMatchObject({
      box: [1499, 0, 1499.5, 1],
    });
    expect(asked()).toBeLessThan(10_000);
  });

  it("reads the records in a box with the .qix", async () => {
    const { asked, sources } = open();
    const records = await all((await openShapefile(sources)).records({ box: [100, 0, 102, 1] }));
    expect(numbersOf(records)).toEqual([101, 102, 103]);
    expect(asked()).toBeLessThan(large.length / 40);
  });

  it("joins requests for records that are close to each other", async () => {
    const { files, sources } = open();
    const file = await openShapefile(sources);
    expect(await all(file.records({ numbers: [1, 2, 3, 4, 1000] }))).toHaveLength(5);
    expect(files.shp.asked.requests).toBe(1 + 2);
  });

  it("joins requests across the gap that is asked for", async () => {
    expect(await requestsWith()).toBe(3);
    expect(await requestsWith(65_536)).toBe(1);
    expect(await requestsWith(0)).toBe(3);
  });

  it("makes as many requests at once as it is asked to", async () => {
    expect(await mostWith()).toBe(4);
    expect(await mostWith(1)).toBe(1);
    expect(await mostWith(9)).toBe(9);
  });

  it.each([{ maxGap: -1 }, { maxGap: NaN }, { atOnce: 0 }, { atOnce: 1.5 }])(
    "refuses %j",
    async (requests) => {
      await expect(openShapefile({ shp: large }, { requests })).rejects.toThrow(RangeError);
    },
  );

  it.each([true, false])(
    "reads small records in a box only once, with a .qix: %s",
    async (tree) => {
      const { files, sources } = open(tree);
      const file = await openShapefile(sources);
      const box = [100, 0, 1500, 1] as const;
      const first = await all(file.records({ box }));
      expect(first).toHaveLength(1401);
      expect(files.shp.asked.bytes).toBeLessThan(large.length * 1.01);
      expect(files.shx.asked.bytes).toBeLessThan(COUNT * 8 * 1.1);
      expect(await all(file.records({ box }))).toEqual(first);
    },
  );

  it.each([true, false])("does not read what is there already, with a .qix: %s", async (tree) => {
    const { files, sources } = open(tree);
    const file = await openShapefile(sources);
    const known = new Set<number>();
    const without = (number: number) => known.has(number);
    const box = [100, 0, 300, 1] as const;
    for await (const { number } of file.records({ box, without })) {
      known.add(number);
    }
    expect(known.size).toBe(201);
    const before = files.shp.asked.bytes;
    expect(await all(file.records({ box, without }))).toEqual([]);
    expect(files.shp.asked.bytes).toBe(before);
    // Only the one beside them is new.
    const more = [100, 0, 301, 1] as const;
    expect(numbersOf(await all(file.records({ box: more, without })))).toEqual([302]);
    expect(files.shp.asked.bytes - before).toBeLessThan(tree ? 200_000 : 10_000);
    const numbers = [302, 303, 301];
    expect(numbersOf(await all(file.records({ numbers, without })))).toEqual([302, 303]);
    expect((await all(file.records({ without })))[0]?.number).toBe(1);
  });

  it("does not read a large record that is not in the box", async () => {
    const far = Array.from({ length: 10_000 }, () => corners(50)).flat();
    const file = shp(5, [boxed(corners(0), 0), boxed(far, 50), boxed(corners(1), 1)]);
    const shapes = counted(file);
    const opened = await openShapefile({ shp: shapes.read, shx: shxOf(file) });
    expect(numbersOf(await all(opened.records({ box: [0, 0, 2, 1] })))).toEqual([1, 3]);
    expect(shapes.asked.bytes).toBeLessThan(2000);
    // One that is in the box comes in its place, between those that were read before.
    expect(numbersOf(await all(opened.records({ box: [0, 0, 60, 1] })))).toEqual([1, 2, 3]);
    const again = await openShapefile({ shp: file, shx: shxOf(file) });
    const records = await all(again.records({ box: [0, 0, 60, 1] }));
    expect(records).toEqual(await all(again.records()));
  });

  it("does not read on when it is stopped", async () => {
    const { files, sources } = open();
    for await (const { number } of (await openShapefile(sources)).records()) {
      if (number === 3) {
        break;
      }
    }
    expect(files.shp.asked.bytes).toBeLessThan(large.length / 2);

    const controller = new AbortController();
    const seen: number[] = [];
    const reading = async () => {
      const file = await openShapefile(sources);
      for await (const { number } of file.records({ signal: controller.signal })) {
        seen.push(number);
        controller.abort(new Error("enough"));
      }
    };
    await expect(reading()).rejects.toThrow("enough");
    expect(seen).toEqual([1]);
  });

  it("gives the signal to the function", async () => {
    const { signal } = new AbortController();
    const signals = new Set<unknown>();
    const file = await openShapefile({
      shp: async (offset, length, given) => {
        signals.add(given);
        return large.subarray(offset, offset + length);
      },
      shx: shxOf(large),
    });
    await file.record(1, { signal });
    expect([...signals]).toEqual([null, signal]);
    expectTypeOf<Parameters<ReadRange>[2]>().toEqualTypeOf<AbortSignal | null>();
  });

  it("says when more comes than was asked for, as from a server without ranges", async () => {
    await expect(openShapefile({ shp: async () => large })).rejects.toThrow(/range/);
  });
});

describe("a box", () => {
  const BOX = [1.5, 1.5, 3, 3] as const;
  const root = { box: [0, 0, 5, 5] as const };

  it("gives the records whose box touches it, with and without a .qix", async () => {
    const { reasons, options } = reported();
    const tree = qix(4, { ...root, ids: [1], children: [{ box: [3, 3, 5, 5], ids: [2] }] });
    const big = qix(4, { ...root, ids: [2, 0, 1] }, false);
    for (const files of [FILES, { ...FILES, qix: tree }, { ...FILES, qix: big }]) {
      const open = await openShapefile(files, options);
      expect(numbersOf(await all(open.records({ box: BOX })))).toEqual([2, 3]);
      expect(await all(open.records({ box: [7, 7, 8, 8] }))).toEqual([]);
      expect(numbersOf(await all(open.records({ box: BOX, numbers: [3, 1] })))).toEqual([3]);
      expect(numbersOf(await all(open.records({ box: BOX, numbers: [3, 2, 1, 3] })))).toEqual([
        3, 2, 3,
      ]);
    }
    expect(reasons).toEqual([]);
  });

  it("must have its west before its east", async () => {
    const open = await openShapefile(FILES);
    await expect(all(open.records({ box: [3, 0, 1, 1] }))).rejects.toThrow(RangeError);
    await expect(all(open.records({ box: [0, 0, NaN, 1] }))).rejects.toThrow(RangeError);
  });

  it.each([
    ["for another number of records", qix(3, { ...root, ids: [0] })],
    ["with a record that does not exist", qix(4, { ...root, ids: [1, 9] })],
    ["that is cut off", qix(4, { ...root, ids: [1, 2] }).subarray(0, 60)],
    ["that is something else", new Uint8Array(100)],
  ])("is found without a .qix %s", async (_, wrong) => {
    const { reasons, options } = reported();
    const open = await openShapefile({ ...FILES, qix: wrong }, options);
    expect(numbersOf(await all(open.records({ box: BOX })))).toEqual([2, 3]);
    expect(numbersOf(await all(open.records({ box: BOX })))).toEqual([2, 3]);
    expect(reasons).toEqual([["wrongIndex", "qix"]]);
  });
});

describe("the .shx", () => {
  const right = shxOf(SHP);
  const changed = (at: number, value: number) => {
    const bytes = right.slice();
    new DataView(bytes.buffer).setInt32(at, value);
    return bytes;
  };

  it("is made again when it is missing", async () => {
    const { reasons, options } = reported();
    const open = await openShapefile({ shp: SHP, dbf: FILES.dbf }, options);
    expect(open.count).toBe(4);
    expect((await open.record(3))?.shape).toMatchObject({ x: 3 });
    expect(reasons).toEqual([["missingIndex", "shx"]]);
  });

  it.each([
    ["with a wrong offset", changed(108, 53)],
    ["with an offset beyond the file", changed(108, 2 ** 30)],
    ["with a negative offset", changed(108, -8)],
    ["with a wrong length", changed(112, 2)],
    ["with the place of another record", changed(108, 50)],
    ["for fewer records", shxOf(shp(1, [point(1, 1), point(2, 2)]))],
    ["that is cut off", right.subarray(0, 110)],
    ["that is something else", new Uint8Array(200)],
  ])("is made again when it is one %s", async (_, wrong) => {
    const { reasons, options } = reported();
    const open = await openShapefile({ ...FILES, shx: wrong }, options);
    const shapes = (await all(open.records())).map(({ shape }) => shape);
    expect(shapes).toMatchObject([{ x: 1 }, { x: 2 }, { x: 3 }, null]);
    expect(reasons).toEqual([["wrongIndex", "shx"]]);
    const inBox = await openShapefile({ ...FILES, shx: wrong });
    expect(numbersOf(await all(inBox.records({ box: [2, 2, 3, 3] })))).toEqual([2, 3]);
  });
});

it("does not stop one reading when another is stopped while the .shx is made again", async () => {
  const wrong = FILES.shx.slice();
  new DataView(wrong.buffer).setInt32(100, 53);
  const { reasons, options } = reported();
  const { read } = counted(SHP);
  const controller = new AbortController();
  const open = await openShapefile(
    {
      shx: wrong,
      shp: async (offset, length, signal) => {
        const isWalk = signal !== null && length > 1000;
        if (isWalk) {
          controller.abort();
        }
        await Promise.resolve();
        signal?.throwIfAborted();
        return read(offset, length, signal);
      },
    },
    options,
  );
  const stopped = open.record(1, { signal: controller.signal });
  const other = open.record(1);
  await expect(stopped).rejects.toThrow(expect.objectContaining({ name: "AbortError" }));
  expect((await other)?.shape).toMatchObject({ x: 1 });
  expect(reasons).toEqual([["wrongIndex", "shx"]]);
});

describe("errors", () => {
  it("throw, or leave out the shape", async () => {
    const broken = shp(3, [
      poly(3, [[0, 0, 1, 1]]),
      content(["int", [3]], ["double", [0, 0, 0, 0]], ["int", [1, 99, 0]]),
    ]);
    const files = { shp: broken, shx: shxOf(broken) };
    await expect((await openShapefile(files)).record(2)).rejects.toThrow(ShapefileError);
    const { reasons, options } = reported({ errors: "report" });
    const records = await all((await openShapefile(files, options)).records());
    expect(records.map(({ shape }) => shape?.type)).toEqual(["polyline", undefined]);
    expect(reasons).toEqual([["invalidRecord", "shp"]]);
  });

  it("of a file that is cut off come with the record", async () => {
    const files = { shp: SHP.subarray(0, 150), shx: FILES.shx, dbf: FILES.dbf.subarray(0, 120) };
    const strict = await openShapefile(files);
    expect((await strict.record(1))?.shape).toMatchObject({ x: 1 });
    await expect(strict.record(3)).rejects.toThrow(/cut off/);
    const { reasons, options } = reported({ errors: "report" });
    const open = await openShapefile(files, options);
    expect(await open.record(3)).toEqual({
      number: 3,
      shape: null,
      attributes: { NAME: null, SIZE: null },
    });
    expect(reasons.map(([reason]) => reason)).toContain("cutOff");
  });

  it("in the .dbf leave the shapes, as with readShapefile", async () => {
    const files = { ...FILES, dbf: new Uint8Array(100) };
    await expect(openShapefile(files)).rejects.toThrow(ShapefileError);
    const { reasons, options } = reported({ errors: "report" });
    const open = await openShapefile(files, options);
    expect(await open.record(1)).toEqual({
      number: 1,
      shape: { type: "point", x: 1, y: 1 },
      attributes: {},
    });
    expect(reasons).toEqual([["wrongFormat", "dbf"]]);
    await expect(openShapefile({ dbf: files.dbf }, options)).rejects.toThrow(ShapefileError);
  });

  it("of the source are passed on", async () => {
    await expect(openShapefile({ shp: missing }, { errors: "report" })).rejects.toThrow("404");
  });
});

describe("openShapefiles", () => {
  it("finds the files that belong together, such as those dropped on a page", async () => {
    const opened = await openShapefiles([
      new File([SHP.slice()], "a.SHP"),
      new File([FILES.shx.slice()], "a.shx"),
      new File([FILES.dbf.slice()], "a.dbf"),
      new File(["x"], "a.shp.xml"),
      { path: "data/b.shp", source: counted(SHP).read },
      { path: "data/b.shx", source: FILES.shx },
    ]);
    expect(opened.map(({ name, path, count }) => [name, path, count])).toEqual([
      ["a", "a", 4],
      ["b", "data/b", 4],
    ]);
    expect(await opened[0]?.record(1)).toMatchObject({ attributes: { NAME: "a" } });
    expect(await openShapefiles([])).toEqual([]);
  });

  it("says in which file an error is, or leaves out the shapefile", async () => {
    const files = [
      { path: "x/bad.shp", source: new Uint8Array(100) },
      { path: "good.dbf", source: FILES.dbf },
    ];
    await expect(openShapefiles(files)).rejects.toMatchObject({ path: "x/bad.shp" });
    const reports: ShapefileReport[] = [];
    const opened = await openShapefiles(files, {
      errors: "report",
      onReport: (report) => reports.push(report),
    });
    expect(opened.map(({ name }) => name)).toEqual(["good"]);
    expect(reports).toMatchObject([{ reason: "wrongFormat", path: "x/bad.shp" }]);
  });
});
