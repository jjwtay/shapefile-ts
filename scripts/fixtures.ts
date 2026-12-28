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

import { SOURCES } from "./fixtures/sources.ts";
import { csvOf, TABLES, TYPES } from "./fixtures/tables.ts";

/** GDAL 3.13.4. */
const IMAGE =
  "ghcr.io/osgeo/gdal@sha256:5a17c490fec60341b8c560265e0df28328bee270f1e545cd751c305cf4204c18";
const SHAPES = fileURLToPath(new URL("../packages/parser/tests/fixtures/gdal/", import.meta.url));
const DBF = fileURLToPath(new URL("../packages/parser/tests/fixtures/dbf/", import.meta.url));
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
  const script = ["set -e", ...COMMANDS].join("\n");
  execFileSync("docker", [...run, "-w", "/work", IMAGE, "sh", "-c", script], { stdio: "inherit" });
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
