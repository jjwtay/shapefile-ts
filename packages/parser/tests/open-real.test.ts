import { readFileSync } from "node:fs";

import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
import { describe, expect, it } from "vitest";

import { type Box, openShapefile, readShapefiles, type ShapefileReport } from "../src/index.js";
import { all } from "./support/counted.js";

interface Answer {
  readonly name: string;
  readonly box: Box;
  readonly numbers: readonly number[];
}

const fixture = (path: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/part/${path}`, import.meta.url)));
const zipped = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../zip-adapter-testing/fixtures/${name}.zip`, import.meta.url)),
  );

/** The files of a zip, by their extension. */
async function filesOf(name: string) {
  const entries = await fflateAdapter.read(zipped(name));
  const read = await Promise.all(
    entries.map(async ({ path, bytes }) => [path.slice(name.length + 1), await bytes()] as const),
  );
  const { shp, shx, dbf, cpg, prj } = Object.fromEntries(read);
  if (!shp || !shx || !dbf || !cpg || !prj) {
    throw new Error(`${name} lacks a file`);
  }
  return { shp, shx, dbf, cpg, prj };
}

const answers: readonly Answer[] = JSON.parse(new TextDecoder().decode(fixture("boxes.json")));
const names = [...new Set(answers.map(({ name }) => name))];

describe.each(names)("%s, opened", (name) => {
  it("gives the records that readShapefiles gives", async () => {
    const reports: ShapefileReport[] = [];
    const open = await openShapefile(await filesOf(name), {
      onReport: (report) => reports.push(report),
    });
    const [whole] = await readShapefiles(zipped(name), { zip: fflateAdapter });
    expect(await all(open.records())).toEqual(whole?.records);
    expect(open.count).toBe(whole?.records.length);
    expect(reports).toEqual([]);
  });

  it.each(["with its .qix", "without one"])("gives the records in a box: %s", async (kind) => {
    const files = await filesOf(name);
    const reports: ShapefileReport[] = [];
    const open = await openShapefile(
      kind === "without one" ? files : { ...files, qix: fixture(`${name}.qix`) },
      { onReport: (report) => reports.push(report) },
    );
    for (const { box, numbers } of answers.filter((answer) => answer.name === name)) {
      const records = await all(open.records({ box }));
      expect(records.map(({ number }) => number)).toEqual(numbers);
    }
    expect(reports).toEqual([]);
  });
});
