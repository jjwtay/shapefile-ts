import type { NamedShapefileInput, WriteShapefilesOptions } from "../write-types.js";
import type { ShapefileReport } from "../report-types.js";
import type { ZipFile } from "../zip-types.js";
import { onFailure, reportWithPath } from "./with-paths.js";
import { writeShapefile } from "./write-shapefile.js";

/** The files that are written, in the order in which they are in the zip. */
const WRITTEN = ["shp", "shx", "dbf", "cpg", "prj", "qix"] as const;
/** Files that say where the records of another file are. */
const INDEX = /\.(?:qix|sbn|sbx|idx|ind|fbn|fbx|ain|aih|atx|ixs|mxs)$/i;

async function filesOf(
  shapefile: NamedShapefileInput,
  options: WriteShapefilesOptions,
): Promise<ZipFile[]> {
  const { path } = shapefile;
  const paths = new Map(WRITTEN.map((extension) => [extension, { path: `${path}.${extension}` }]));
  const byExtension: ReadonlyMap<string, { readonly path: string }> = paths;
  const onReport = (report: ShapefileReport): void => reportWithPath(byExtension, options, report);
  let written: ZipFile[] = [];
  try {
    const { files } = writeShapefile(shapefile, { ...options, onReport });
    written = WRITTEN.flatMap((extension) => {
      const bytes = files[extension];
      return bytes === undefined ? [] : [{ path: `${path}.${extension}`, bytes }];
    });
  } catch (error) {
    // Those of single records are reported already, so this is one of the whole file.
    onFailure(byExtension, { ...options, errors: "throw" }, error);
  }
  const taken = new Set(Array.from(paths.values(), (file) => file.path.toLowerCase()));
  for (const file of shapefile.files ?? []) {
    if (options.qix === true && /\.qix$/i.test(file.path)) {
      continue; // There is a new one.
    }
    if (INDEX.test(file.path)) {
      options.onReport?.({
        reason: "leftOutIndex",
        file: file.path.slice(file.path.lastIndexOf(".") + 1),
        path: file.path,
        offset: 0,
        message: `${file.path} is an index of the files that were read, and is left out`,
      });
    } else if (!taken.has(file.path.toLowerCase())) {
      written.push({ path: file.path, bytes: await file.bytes() });
    }
  }
  return written;
}

/**
 * Writes shapefiles into a zip.
 *
 * @param shapefiles - The shapefiles with their paths. Those that `readShapefiles`
 * gives can be written as they are, with their other files, such as the `.shp.xml`.
 * @param options - The zip adapter, and what {@link writeShapefile} takes.
 * @returns The bytes of the zip.
 * @throws What {@link writeShapefile} throws, with the `path` of the file, and a
 * `TypeError` for an adapter that cannot write, or two shapefiles with one path.
 *
 * @example
 * ```ts
 * import { writeShapefiles } from "@shapefile-ts/parser";
 * import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
 *
 * const bytes = await writeShapefiles([{ path: "cities", records }], { zip: fflateAdapter });
 * ```
 */
export async function writeShapefiles(
  shapefiles: Iterable<NamedShapefileInput>,
  options: WriteShapefilesOptions,
): Promise<Uint8Array> {
  const { zip } = options;
  if (typeof zip.write !== "function") {
    throw new TypeError("This zip adapter cannot write. That of unzipit only reads");
  }
  const inputs = [...shapefiles];
  const paths = new Set<string>();
  for (const { path } of inputs) {
    if (paths.has(path.toLowerCase())) {
      throw new TypeError(`Two shapefiles have the path ${path}`);
    }
    paths.add(path.toLowerCase());
  }
  const files = new Map<string, ZipFile>();
  for (const shapefile of inputs) {
    for (const file of await filesOf(shapefile, options)) {
      const key = file.path.toLowerCase();
      if (files.has(key)) {
        throw new TypeError(`Two files have the path ${file.path}`);
      }
      files.set(key, file);
    }
  }
  return zip.write([...files.values()]);
}
