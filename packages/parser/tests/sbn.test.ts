import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { type Box, openShapefile, openShapefiles, type ShapefileReport } from "../src/index.js";
import { all, counted } from "./support/counted.js";

const file = (extension: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/sbn/blockgroups.${extension}`, import.meta.url)));
/** 663 block groups of San Francisco, with an index of ArcGIS. */
const [SHP, SHX, SBN] = [file("shp"), file("shx"), file("sbn")];
const COUNT = 663;

/** The records in a box, and what was reported. */
async function find(box: Box, sbn?: Uint8Array) {
  const reports: ShapefileReport[] = [];
  const open = await openShapefile(
    { shp: SHP, shx: SHX, ...(sbn && { sbn }) },
    { onReport: (report) => reports.push(report) },
  );
  const records = await all(open.records({ box }));
  return {
    numbers: records.map(({ number }) => number),
    reasons: reports.map(({ reason, file: about }) => [reason, about]),
  };
}

describe("an .sbn of ArcGIS", () => {
  it("finds the same records as the boxes in the .shp", async () => {
    const { box } = await openShapefile({ shp: SHP, shx: SHX });
    const [west, south, east, north] = box ?? [0, 0, 0, 0];
    const steps = 9;
    let total = 0;
    for (let i = 0; i < steps; i += 1) {
      for (let j = 0; j < steps; j += 1) {
        const [w, h] = [(east - west) / steps, (north - south) / steps];
        // Of different sizes, also a single position.
        const size = (i + j) % 4;
        const x = west + i * w;
        const y = south + j * h;
        const part = [x, y, x + (size * w) / 2, y + (size * h) / 2] as const;
        const found = await find(part, SBN);
        expect(found).toEqual({ ...(await find(part)), reasons: [] });
        total += found.numbers.length;
      }
    }
    expect(total).toBeGreaterThan(COUNT);
    expect((await find([west, south, east, north], SBN)).numbers).toHaveLength(COUNT);
    expect((await find([east + 1, south, east + 2, north], SBN)).numbers).toEqual([]);
  });

  it("finds each record at the corners of its box", async () => {
    const open = await openShapefile({ shp: SHP, shx: SHX, sbn: SBN });
    for await (const { number, shape } of open.records()) {
      if (shape !== null && shape.type !== "point" && number % 7 === 0) {
        const [west, south, east, north] = shape.box;
        for (const corner of [
          [west, south, west, south] as const,
          [east, north, east, north] as const,
        ]) {
          const found = await all(open.records({ box: corner }));
          expect(found.map((record) => record.number)).toContain(number);
        }
      }
    }
  });

  it("is used instead of looking at every record", async () => {
    const { box } = await openShapefile({ shp: SHP, shx: SHX });
    const [west, south] = box ?? [0, 0, 0, 0];
    const bytesFor = async (withIndex: boolean) => {
      const [shp, sbn] = [counted(SHP), counted(SBN)];
      const open = await openShapefile({
        shp: shp.read,
        shx: SHX,
        ...(withIndex && { sbn: sbn.read }),
      });
      await all(open.records({ box: [west, south, west, south] }));
      return shp.asked.bytes;
    };
    expect(await bytesFor(true)).toBeLessThan((await bytesFor(false)) / 4);
  });

  it("is found by its name", async () => {
    const [open] = await openShapefiles(
      Object.entries({ shp: SHP, shx: SHX, sbn: SBN }).map(([extension, source]) => ({
        path: `a.${extension}`,
        source,
      })),
      { onReport: ({ message }) => expect.unreachable(message) },
    );
    expect(open?.count).toBe(COUNT);
  });

  const changed = (at: number, value: number) => {
    const bytes = SBN.slice();
    new DataView(bytes.buffer).setInt32(at, value);
    return bytes;
  };
  it.each<[string, Uint8Array]>([
    ["is another file", new TextEncoder().encode("Dummy file. Not really an index.\n")],
    ["is empty", new Uint8Array(0)],
    ["is for another number of records", changed(28, 662)],
    ["is cut off", SBN.subarray(0, 3000)],
    ["has nodes of another size", changed(104, 6)],
    ["has more records in a node than there are", changed(112, 9999)],
    ["has a record that does not exist", changed(SBN.length - 4, 9999)],
    ["has a bin of another size", changed(6768, 4)],
  ])("is not used when it %s", async (_, wrong) => {
    const { numbers, reasons } = await find([-1e9, -1e9, 1e9, 1e9], wrong);
    expect(numbers).toHaveLength(COUNT);
    expect(reasons).toEqual([["wrongIndex", "sbn"]]);
  });
});
