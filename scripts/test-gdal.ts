/**
 * Writes shapefiles, and checks that GDAL reads from them what it read from the
 * originals, without a warning: `npm run test:gdal`. It needs Docker, and the
 * packages have to be built. What GDAL read from the originals is in the fixtures.
 */
import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { gunzipSync } from "node:zlib";

import { fromGeoJson } from "@shapefile-ts/geojson";
import { readShapefiles, readShp, writeShapefile, writeShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

import { GDAL_IMAGE } from "./fixtures/image.ts";

const SHAPES = fileURLToPath(new URL("../packages/parser/tests/fixtures/gdal/", import.meta.url));
const ZIPS = fileURLToPath(new URL("../packages/zip-adapter-testing/fixtures/", import.meta.url));
const JSON_OPTIONS =
  "-f GeoJSON -lco SIGNIFICANT_FIGURES=17 -lco COORDINATE_PRECISION=17 -lco WRITE_NAME=NO";

/** Values of every type and at the edges of what a field can have. */
const VALUES = [
  {
    text: "Zürich, 東京",
    int: -12,
    large: 9007199254740991,
    real: 0.1,
    tiny: 1.5e-10,
    day: "2026-12-28",
    open: true,
  },
  {
    text: "é".repeat(127),
    int: 7,
    large: 1,
    real: -1234.5,
    tiny: -1e300,
    day: "1901-01-02",
    open: false,
  },
  { text: null, int: null, large: null, real: null, tiny: null, day: null, open: null },
] as const;

const work = await mkdtemp(path.join(tmpdir(), "shapefile-ts-gdal-"));
try {
  const save = async (name: string, files: object): Promise<void> => {
    await mkdir(path.join(work, name));
    for (const [extension, bytes] of Object.entries(files)) {
      await writeFile(path.join(work, name, `${name}.${extension}`), bytes);
    }
  };
  const commands: string[] = [];
  /** What GDAL has to say of each file that it makes. */
  const checks: { readonly file: string; readonly isRight: (text: string) => boolean }[] = [];

  for (const file of globSync("*.shp", { cwd: SHAPES })) {
    const name = path.basename(file, ".shp");
    const { records } = readShp(readFileSync(path.join(SHAPES, file)));
    const written = records.map(({ number, shape }) => ({
      shape,
      attributes: { id: String(number) },
    }));
    await save(name, writeShapefile({ records: written }).files);
    commands.push(
      `ogr2ogr -f CSV ${name}.csv ${name}/${name}.shp -lco GEOMETRY=AS_WKT --config OGR_WKT_PRECISION 17`,
    );
    const expected = readFileSync(path.join(SHAPES, `${name}.csv`), "utf8");
    checks.push({ file: `${name}.csv`, isRight: (text) => text === expected });
  }

  for (const file of globSync("*.zip", { cwd: ZIPS })) {
    const name = path.basename(file, ".zip");
    const expected: unknown = JSON.parse(
      gunzipSync(readFileSync(path.join(ZIPS, `${name}.json.gz`))).toString(),
    );
    const read = await readShapefiles(readFileSync(path.join(ZIPS, file)), { zip: fflateAdapter });
    await writeFile(path.join(work, file), await writeShapefiles(read, { zip: fflateAdapter }));
    commands.push(`ogr2ogr ${JSON_OPTIONS} ${name}.json /vsizip/${file}`);
    checks.push({
      file: `${name}.json`,
      isRight: (text) => isDeepStrictEqual(JSON.parse(text), expected),
    });
  }

  const [table] = fromGeoJson({
    type: "FeatureCollection",
    features: VALUES.map((properties, i) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [i, i + 0.5] },
      properties,
    })),
  });
  if (table === undefined) {
    throw new Error("There is no shapefile");
  }
  await save("values", writeShapefile(table).files);
  commands.push(
    `ogr2ogr ${JSON_OPTIONS} values.json values/values.shp`,
    "ogrinfo -so -al values/values.shp > values.txt",
  );
  checks.push(
    {
      file: "values.json",
      isRight: (text) => {
        const { features } = JSON.parse(text) as { features: { properties: unknown }[] };
        return isDeepStrictEqual(
          features.map(({ properties }) => properties),
          VALUES.map((row) => ({ ...row, day: row.day })),
        );
      },
    },
    { file: "values.txt", isRight: (text) => text.includes("WGS 84") || text.includes("WGS_1984") },
  );

  const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
  const run = ["run", "--rm", "--network", "none", "--user", user, "-v", `${work}:/work`];
  // GDAL writes its warnings to the standard error.
  const script = ["set -e", "exec 2> warnings.txt", ...commands].join("\n");
  let failed = 0;
  try {
    execFileSync("docker", [...run, "-w", "/work", GDAL_IMAGE, "sh", "-c", script], {
      stdio: "inherit",
    });
  } catch {
    failed += 1;
    console.error("GDAL failed");
  }
  const warnings = await readFile(path.join(work, "warnings.txt"), "utf8");
  if (warnings !== "") {
    failed += 1;
    console.error(warnings);
  }
  for (const { file, isRight } of checks) {
    const text = await readFile(path.join(work, file), "utf8").catch(() => "");
    if (text === "" || !isRight(text)) {
      failed += 1;
      console.error(`${file} is not as expected:\n${text.slice(0, 1500)}`);
    }
  }
  console.log(`GDAL read ${checks.length} files, and ${failed} checks failed`);
  process.exitCode = failed === 0 ? 0 : 1;
} finally {
  await rm(work, { recursive: true, force: true });
}
