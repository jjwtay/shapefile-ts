/**
 * Makes the shapefiles and tables of `packages/parser/tests/fixtures/` with GDAL,
 * and what GDAL reads from them and from the zips in
 * `packages/zip-adapter-testing/fixtures/`: `npm run fixtures`. It needs Docker.
 * The files are committed, so the tests do not.
 */
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { globSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import { BOXES, INDEXED } from "./fixtures/boxes.ts";
import { KNOWN_CODES, OTHER_CODES } from "./fixtures/crs.ts";
import { GDAL_IMAGE } from "./fixtures/image.ts";
import { SOURCES } from "./fixtures/sources.ts";
import { csvOf, TABLES, TYPES } from "./fixtures/tables.ts";

const SHAPES = fileURLToPath(new URL("../packages/parser/tests/fixtures/gdal/", import.meta.url));
const DBF = fileURLToPath(new URL("../packages/parser/tests/fixtures/dbf/", import.meta.url));
const PART = fileURLToPath(new URL("../packages/parser/tests/fixtures/part/", import.meta.url));
const WKT = fileURLToPath(new URL("../packages/parser/tests/fixtures/", import.meta.url));
const ZIPS = fileURLToPath(new URL("../packages/zip-adapter-testing/fixtures/", import.meta.url));

const zips = globSync("*.zip", { cwd: ZIPS }).map((file) => path.basename(file, ".zip"));

const COMMANDS = [
  ...SOURCES.flatMap(({ name, type }) => [
    `ogr2ogr -lco SHPT=${type} -select id ${name}.shp ${name}.source.csv -oo GEOM_POSSIBLE_NAMES=WKT -oo KEEP_GEOM_COLUMNS=NO -a_srs EPSG:4326`,
    `ogr2ogr -f CSV ${name}.csv ${name}.shp -lco GEOMETRY=AS_WKT --config OGR_WKT_PRECISION 17`,
  ]),
  ...TABLES.map(
    ({ encoding }) =>
      `ogr2ogr -f "ESRI Shapefile" -lco ENCODING=${encoding} -lco SHPT=NONE ${encoding}.dbf ${encoding}.csv -oo EMPTY_STRING_AS_NULL=YES`,
  ),
  ...INDEXED.flatMap((name) => [
    `ogr2ogr -f "ESRI Shapefile" indexed/${name}.shp /vsizip/${name}.zip -lco ENCODING=UTF-8`,
    `ogrinfo indexed/${name}.shp -sql "CREATE SPATIAL INDEX ON ${name}" > /dev/null`,
    `mv indexed/${name}.qix .`,
  ]),
  ...KNOWN_CODES.map((code) => `gdalsrsinfo --single-line -o wkt_esri EPSG:${code} >> known.txt`),
  ...["wkt1", "wkt2"].flatMap((format) =>
    OTHER_CODES.map(
      (code) => `gdalsrsinfo --single-line -o ${format} EPSG:${code} >> crs-other.txt`,
    ),
  ),
  // The numbers of GDAL begin with 0.
  ...BOXES.map(
    ({ name, box }, i) =>
      `ogr2ogr -f CSV box${i}.csv /vsizip/${name}.zip -spat ${box.join(" ")} -sql "SELECT FID AS id FROM ${name}"`,
  ),
  ...zips.map(
    (name) =>
      `ogr2ogr -f GeoJSON -lco SIGNIFICANT_FIGURES=17 -lco COORDINATE_PRECISION=17 -lco WRITE_NAME=NO ${name}.json /vsizip/${name}.zip`,
  ),
];

const work = await mkdtemp(path.join(tmpdir(), "shapefile-ts-fixtures-"));
try {
  for (const { name, shapes } of SOURCES) {
    const rows = shapes.map((shape, i) => `"${shape}",${i + 1}\n`);
    await writeFile(path.join(work, `${name}.source.csv`), `WKT,id\n${rows.join("")}`);
  }
  for (const table of TABLES) {
    await writeFile(path.join(work, `${table.encoding}.csv`), csvOf(table));
    await writeFile(path.join(work, `${table.encoding}.csvt`), TYPES);
  }
  for (const name of zips) {
    await copyFile(path.join(ZIPS, `${name}.zip`), path.join(work, `${name}.zip`));
  }
  const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
  const run = ["run", "--rm", "--network", "none", "--user", user, "-v", `${work}:/work`];
  const script = ["set -e", "mkdir indexed", ...COMMANDS].join("\n");
  execFileSync("docker", [...run, "-w", "/work", GDAL_IMAGE, "sh", "-c", script], {
    stdio: "inherit",
  });
  const keep = async (directory: string, files: readonly string[]): Promise<void> => {
    await mkdir(directory, { recursive: true });
    for (const file of files) {
      await copyFile(path.join(work, file), path.join(directory, file));
    }
  };
  await keep(
    SHAPES,
    SOURCES.flatMap(({ name }) => [`${name}.shp`, `${name}.csv`]),
  );
  await keep(
    DBF,
    TABLES.flatMap(({ encoding }) => [`${encoding}.dbf`, `${encoding}.cpg`]),
  );
  await keep(
    PART,
    INDEXED.map((name) => `${name}.qix`),
  );
  const linesOf = async (file: string): Promise<string[]> =>
    (await readFile(path.join(work, file), "utf8")).split("\n").filter((line) => line !== "");
  const known = await linesOf("known.txt");
  if (known.length !== KNOWN_CODES.length) {
    throw new Error(`GDAL knows ${known.length} of ${KNOWN_CODES.length} coordinate systems`);
  }
  const pairs = KNOWN_CODES.map((code, i) => [code, known[i]]);
  await writeFile(path.join(WKT, "crs.json"), `${JSON.stringify(pairs)}\n`);
  await writeFile(
    path.join(WKT, "crs-other.txt"),
    `${(await linesOf("crs-other.txt")).join("\n")}\n`,
  );
  const answers = await Promise.all(
    BOXES.map(async ({ name, box }, i) => {
      const [, ...ids] = (await readFile(path.join(work, `box${i}.csv`), "utf8"))
        .trim()
        .split("\n");
      return { name, box, numbers: ids.map((id) => Number(id) + 1) };
    }),
  );
  await writeFile(path.join(PART, "boxes.json"), `${JSON.stringify(answers)}\n`);
  for (const name of zips) {
    const json = await readFile(path.join(work, `${name}.json`));
    await writeFile(path.join(ZIPS, `${name}.json.gz`), gzipSync(json, { level: 9 }));
  }
  console.log(
    `Made ${SOURCES.length} shapefiles, ${TABLES.length} tables and ${zips.length} lists`,
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
