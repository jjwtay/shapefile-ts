/**
 * Makes the shapefiles of `packages/parser/tests/fixtures/gdal/` with GDAL, and
 * beside each what GDAL reads from it: `npm run fixtures`. It needs Docker. The
 * files are committed, so the tests do not.
 */
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { SOURCES } from "./fixtures/sources.ts";

/** GDAL 3.13.4. */
const IMAGE =
  "ghcr.io/osgeo/gdal@sha256:5a17c490fec60341b8c560265e0df28328bee270f1e545cd751c305cf4204c18";
const OUT = fileURLToPath(new URL("../packages/parser/tests/fixtures/gdal/", import.meta.url));

const COMMANDS = SOURCES.flatMap(({ name, type }) => [
  `ogr2ogr -lco SHPT=${type} -select id ${name}.shp ${name}.source.csv -oo GEOM_POSSIBLE_NAMES=WKT -oo KEEP_GEOM_COLUMNS=NO -a_srs EPSG:4326`,
  `ogr2ogr -f CSV ${name}.csv ${name}.shp -lco GEOMETRY=AS_WKT --config OGR_WKT_PRECISION 17`,
]);

const work = await mkdtemp(path.join(tmpdir(), "shapefile-ts-fixtures-"));
try {
  for (const { name, shapes } of SOURCES) {
    const rows = shapes.map((shape, i) => `"${shape}",${i + 1}\n`);
    await writeFile(path.join(work, `${name}.source.csv`), `WKT,id\n${rows.join("")}`);
  }
  const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
  const run = ["run", "--rm", "--network", "none", "--user", user, "-v", `${work}:/work`];
  const script = ["set -e", ...COMMANDS].join("\n");
  execFileSync("docker", [...run, "-w", "/work", IMAGE, "sh", "-c", script], { stdio: "inherit" });
  await mkdir(OUT, { recursive: true });
  for (const { name } of SOURCES) {
    await copyFile(path.join(work, `${name}.shp`), path.join(OUT, `${name}.shp`));
    await copyFile(path.join(work, `${name}.csv`), path.join(OUT, `${name}.csv`));
  }
  console.log(`Made ${SOURCES.length} shapefiles in ${OUT}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
