import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { readShp, type ShapefileReport } from "../src/index.js";
import { geometryOf, parseWkt, wktOf } from "./support/wkt.js";

const directory = fileURLToPath(new URL("./fixtures/gdal/", import.meta.url));
const names = globSync("*.shp", { cwd: directory }).map((file) => path.basename(file, ".shp"));

/** Polygons that GDAL does not put into a collection are the faces of a multipatch too. */
function expected(name: string, wkt: string) {
  const geometry = parseWkt(wkt);
  return name === "multipatch" && geometry !== null
    ? {
        type: "surface",
        members: geometry.type === "polygon" ? geometry.members.flat() : geometry.members,
      }
    : geometry;
}

describe("the shapes that GDAL writes", () => {
  it("are of every type", () => {
    expect(names).toHaveLength(17);
  });

  it.each(names)("are read as GDAL reads them: %s", (name) => {
    const reports: ShapefileReport[] = [];
    const { records } = readShp(readFileSync(path.join(directory, `${name}.shp`)), {
      onReport: (report) => reports.push(report),
    });
    const lines = wktOf(readFileSync(path.join(directory, `${name}.csv`), "utf8"));
    expect(records.length).toBeGreaterThan(2);
    expect(records.map(({ shape }) => geometryOf(shape))).toEqual(
      lines.map((wkt) => expected(name, wkt)),
    );
    expect(reports).toEqual([]);
  });
});
