import { readFileSync } from "node:fs";

import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
import { describe, expect, it } from "vitest";

import {
  openShapefile,
  writeQix,
  writeShapefile,
  writeShapefiles,
  writeShp,
} from "../src/index.js";
import { all } from "./support/counted.js";

const zipped = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../zip-adapter-testing/fixtures/${name}.zip`, import.meta.url)),
  );
const point = (x: number, y: number) => ({ type: "point", x, y }) as const;

describe("writeQix", () => {
  it.each(["ne_110m_admin_0_countries", "ne_110m_populated_places_simple"])(
    "writes the same bytes as GDAL: %s",
    async (name) => {
      const files = await fflateAdapter.read(zipped(name));
      const shp = await files.find(({ path }) => path.endsWith(".shp"))?.bytes();
      const expected = readFileSync(new URL(`./fixtures/part/${name}.qix`, import.meta.url));
      expect(Buffer.compare(writeQix(shp ?? new Uint8Array(0)), expected)).toBe(0);
    },
  );

  it("counts null shapes, and does not find them", async () => {
    const shapes = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? null : point(i, i)));
    const { shp, shx } = writeShp(shapes);
    const open = await openShapefile(
      { shp, shx, qix: writeQix(shp) },
      { onReport: ({ message }) => expect.unreachable(message) },
    );
    const found = await all(open.records({ box: [2, 2, 8, 8] }));
    expect(found.map(({ number }) => number)).toEqual([3, 5, 6, 8, 9]);
  });

  it("writes an index of a file without shapes", () => {
    expect(writeQix(writeShp([], { type: "point" }).shp)).toHaveLength(16 + 44);
    expect(() => writeQix(new Uint8Array(200))).toThrow(
      expect.objectContaining({ reason: "wrongFormat" }),
    );
  });
});

describe("the option qix", () => {
  const input = { records: [{ shape: point(1, 2) }, { shape: point(3, 4) }] };

  it("adds one to the files", async () => {
    const { files } = writeShapefile(input, { qix: true });
    expect(files.qix).toEqual(writeQix(files.shp ?? new Uint8Array(0)));
    expect(writeShapefile(input).files).not.toHaveProperty("qix");
    expect(writeShapefile({ records: [{}] }, { qix: true }).files).not.toHaveProperty("qix");
  });

  it("puts it in place of that of what was read", async () => {
    const files = [{ path: "a.qix", bytes: async () => new Uint8Array(1) }];
    const reasons: string[] = [];
    const zip = await writeShapefiles([{ ...input, path: "a", files }], {
      zip: fflateAdapter,
      qix: true,
      onReport: ({ reason }) => reasons.push(reason),
    });
    const entry = (await fflateAdapter.read(zip)).find(({ path }) => path === "a.qix");
    expect((await entry?.bytes())?.length).toBeGreaterThan(16);
    expect(reasons).toEqual(["addedField"]);
  });
});
