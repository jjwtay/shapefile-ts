import type { Attributes } from "../dbf-types.js";
import type { ShapefileReport } from "../report-types.js";
import type {
  IsAttributes,
  NamedShapefile,
  ReadShapefilesOptions,
  SourceFile,
} from "../set-types.js";
import type { ZipEntry } from "../zip-types.js";
import { bytesOf } from "./bytes.js";
import { ShapefileError } from "./error.js";
import { type FileSet, findSets } from "./find-sets.js";
import { type CheckedOptions, readShapefile } from "./read-shapefile.js";

const MAX_BYTES = 500_000_000;
/** The files that are read. The others of a set are given as they are. */
const READ = ["shp", "dbf", "cpg", "prj"] as const;

type Data = Uint8Array | ArrayBufferLike;

function isData(input: Data | Iterable<SourceFile>): input is Data {
  return !(Symbol.iterator in input) || input instanceof Uint8Array;
}

/** The files of a zip. */
async function openZip(data: Data, { zip }: ReadShapefilesOptions): Promise<readonly ZipEntry[]> {
  const bytes = bytesOf(data);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new TypeError(
      "These bytes are not a zip. Give a list of files with their names, or use readShapefile",
    );
  }
  if (zip === undefined) {
    throw new TypeError(
      "Reading a zip needs the option zip, such as fflateAdapter of @shapefile-ts/zip-adapter-fflate",
    );
  }
  return zip.read(bytes);
}

async function readWithin(entry: ZipEntry, maxBytes: number): Promise<Uint8Array> {
  const bytes = await entry.bytes({ maxBytes });
  if (bytes.length > maxBytes) {
    throw new RangeError(`${entry.path} has more than ${maxBytes} bytes`);
  }
  return bytes;
}

/** Adds the path of the file to a report. */
function located({ byExtension }: FileSet, report: ShapefileReport): ShapefileReport {
  const path = byExtension.get(report.file)?.path;
  return path === undefined ? report : { ...report, path };
}

async function readSet<A extends Attributes>(
  set: FileSet,
  options: CheckedOptions<A>,
  maxBytes: number,
): Promise<NamedShapefile | undefined> {
  const { path, byExtension } = set;
  const onReport = (report: ShapefileReport): void => options.onReport?.(located(set, report));
  const contents = await Promise.all(
    READ.map(async (extension) => {
      const entry = byExtension.get(extension);
      return entry === undefined ? [] : [[extension, await readWithin(entry, maxBytes)] as const];
    }),
  );
  try {
    return {
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      ...readShapefile(Object.fromEntries(contents.flat()), { ...options, onReport }),
      files: [...byExtension]
        .filter(([extension]) => !READ.some((read) => read === extension))
        .map(([, entry]) => entry),
    };
  } catch (error) {
    if (!(error instanceof ShapefileError)) {
      throw error;
    }
    const { reason, file, record, offset, message } = error;
    const report = { reason, file, offset, message, ...(record !== undefined && { record }) };
    if (options.errors !== "report") {
      throw new ShapefileError(located(set, report));
    }
    onReport(report);
    return undefined;
  }
}

/**
 * Reads all shapefiles of a zip, or of a list of files, such as those that were
 * dropped on a web page. Files belong together by their names.
 *
 * @param input - The bytes of a zip, or the files.
 * @param options - The zip adapter, and what {@link readShapefile} takes.
 * @returns The shapefiles, in the order of the files. A `.dbf` without a `.shp`
 * is one without shapes.
 * @throws A {@link ShapefileError} with the `path` of a file that cannot be
 * read, unless `errors` is `"report"`, a `RangeError` for a file in a zip with
 * more than `maxBytes` bytes, and a `TypeError` for a zip without an adapter.
 *
 * @example
 * ```ts
 * import { readShapefiles } from "@shapefile-ts/parser";
 * import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
 *
 * const [roads] = await readShapefiles(bytes, { zip: fflateAdapter });
 * const dropped = await readShapefiles(event.dataTransfer.files);
 * ```
 */
export async function readShapefiles<A extends Attributes>(
  input: Data | Iterable<SourceFile>,
  options: ReadShapefilesOptions & { readonly isAttributes: IsAttributes<A> },
): Promise<readonly NamedShapefile<A>[]>;
export async function readShapefiles(
  input: Data | Iterable<SourceFile>,
  options?: ReadShapefilesOptions,
): Promise<readonly NamedShapefile[]>;
export async function readShapefiles<A extends Attributes>(
  input: Data | Iterable<SourceFile>,
  options: ReadShapefilesOptions & CheckedOptions<A> = {},
): Promise<readonly NamedShapefile[]> {
  const isZip = isData(input);
  const files = isZip ? await openZip(input, options) : input;
  const maxBytes = isZip ? (options.maxBytes ?? MAX_BYTES) : Infinity;
  const read: NamedShapefile[] = [];
  // One after the other, so that the files of only one are in memory at a time.
  for (const set of findSets(files)) {
    const shapefile = await readSet(set, options, maxBytes);
    if (shapefile !== undefined) {
      read.push(shapefile);
    }
  }
  return read;
}
