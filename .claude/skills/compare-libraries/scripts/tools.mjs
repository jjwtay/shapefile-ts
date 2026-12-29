/**
 * Every library behind the same functions, each used as somebody who knows it would. A function that a
 * library does not have is left out. `files` has the bytes of `shp`, `shx`, `dbf`, `cpg` and so on.
 *
 * - `features(files)`: GeoJSON features, in the order of the records.
 * - `degrees(files)`: the same in degrees, converted with nothing but the `.prj`.
 * - `measures(files)`: for each record, the list of its M values.
 * - `table(files)`: the rows of the `.dbf`, as objects.
 * - `archive(bytes)`: from a zip, `[{ name, features }]`.
 * - `tells(files)`: whether the caller is told that something is wrong with the files.
 * - `first(files, count)`: the first feature or geometry. `count` wraps bytes as a stream or a
 *   function that reads a range, and counts what is read.
 * - `record(files, number, count)` and `box(files, box, count)`: only some records, by their number.
 * - `write(collection, kind)`: a list of `files`, one for each shapefile. `kind` is that of the first
 *   geometry, for a library that has to be told.
 */
import { loadOurs } from "./tools/shapefile-ts.mjs";
import { loadShpjs } from "./tools/shpjs.mjs";
import { loadShapefile } from "./tools/shapefile.mjs";
import { loadLoaders } from "./tools/loaders-gl.mjs";
import { loadMapshaper } from "./tools/mapshaper.mjs";
import { loadRodeo } from "./tools/rodeo.mjs";
import { loadTsShapefile } from "./tools/ts-shapefile.mjs";
import { loadWasm } from "./tools/shapefile-wasm.mjs";
import { loadShpKit } from "./tools/shp-kit.mjs";
import { loadShpWrite } from "./tools/shp-write.mjs";
import { loadDbfFile, loadDbaseReader } from "./tools/dbf.mjs";

/** Only the wanted library is loaded, since each runs in a process of its own. */
export const LOADERS = {
  "shapefile-ts": loadOurs,
  shpjs: loadShpjs,
  shapefile: loadShapefile,
  "loaders.gl": loadLoaders,
  mapshaper: loadMapshaper,
  rodeo: loadRodeo,
  "ts-shapefile": loadTsShapefile,
  "shapefile-wasm": loadWasm,
  "shp-kit": loadShpKit,
  "shp-write": loadShpWrite,
  dbffile: loadDbfFile,
  "dbase-reader": loadDbaseReader,
};
