import type { SourceFile } from "../set-types.js";
import type { ZipEntry, ZipFile } from "../zip-types.js";

/** The files of one shapefile. */
export interface FileSet<T = ZipEntry> {
  /** The path of its files without the extension, as the `.shp` has it. */
  readonly path: string;
  /** The files by their extension in lower case, such as `shp` and `shp.xml`. */
  readonly byExtension: ReadonlyMap<string, T>;
}

/** Whether the file has its bytes, and not a function that reads them. */
function isRead(file: ZipEntry | ZipFile): file is ZipFile {
  return typeof file.bytes !== "function";
}

/** The file with its path, and a function that reads it. */
export function entryOf(file: SourceFile): ZipEntry {
  if ("arrayBuffer" in file) {
    return { path: file.name, bytes: async () => new Uint8Array(await file.arrayBuffer()) };
  }
  return isRead(file) ? { path: file.path, bytes: async () => file.bytes } : file;
}

/** Whether macOS made the file for itself, beside the one with its name. */
function isOfMacOs(path: string): boolean {
  return /(?:^|\/)(?:__MACOSX\/|\._)/.test(path);
}

const MAIN = /^(.*[^/])\.(shp|dbf)$/i;

/** The name of the shapefile that a path belongs to: the longest one that it begins with. */
function nameOf(path: string, names: ReadonlySet<string>): string | undefined {
  const folderEnd = path.lastIndexOf("/");
  for (let dot = path.lastIndexOf("."); dot > folderEnd; dot = path.lastIndexOf(".", dot - 1)) {
    const name = path.slice(0, dot);
    if (names.has(name)) {
      return name;
    }
  }
  return undefined;
}

/**
 * Finds the files that belong together: those with the name of a `.shp`, or of
 * a `.dbf`, in the same folder. Upper and lower case are the same.
 */
export function findSets<T extends { readonly path: string }>(files: readonly T[]): FileSet<T>[] {
  const entries = files.filter(({ path }) => !isOfMacOs(path));
  const paths = new Map<string, string>();
  for (const { path } of entries) {
    const [, name, extension] = MAIN.exec(path) ?? [];
    if (name !== undefined) {
      const key = name.toLowerCase();
      const isFirst = !paths.has(key);
      if (isFirst || extension?.toLowerCase() === "shp") {
        paths.set(key, name);
      }
    }
  }
  const names = new Set(paths.keys());
  const sets = new Map(
    Array.from(paths, ([key, path]) => [key, { path, byExtension: new Map<string, T>() }]),
  );
  for (const entry of entries) {
    const path = entry.path.toLowerCase();
    const name = nameOf(path, names);
    const found = name === undefined ? undefined : sets.get(name)?.byExtension;
    const extension = path.slice((name?.length ?? 0) + 1);
    if (found !== undefined && !found.has(extension)) {
      found.set(extension, entry);
    }
  }
  return [...sets.values()];
}
