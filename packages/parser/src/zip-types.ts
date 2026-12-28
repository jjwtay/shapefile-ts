/** The interface of zip adapters. It has the shape of that of `@kml-ts/parser`, so one works for both. */

/** Options for reading a file of a zip archive. */
export interface ReadBytesOptions {
  /**
   * The most bytes that the file can have, uncompressed.
   *
   * @defaultValue `Infinity`: no limit.
   */
  readonly maxBytes?: number;
}

/** A file in a zip archive. */
export interface ZipEntry {
  /**
   * The path of the file in the archive, with `/` between folders, such as
   * `data/roads.shp`. It is what the archive says: do not use it as a path on
   * disk without checking it.
   */
  readonly path: string;
  /**
   * Reads the content of the file, uncompressed.
   *
   * @param options - Can limit how large the file is; see {@link ReadBytesOptions}.
   * @returns The content.
   * @throws A `RangeError` when the file has more than `maxBytes` bytes, which
   * rejects the promise.
   */
  bytes(options?: ReadBytesOptions): Promise<Uint8Array>;
  /**
   * Reads the content of the file in chunks, each uncompressed when it is asked
   * for, so that a large file is never in memory as a whole. Optional: the parser
   * does not use it. All `@shapefile-ts/zip-adapter-*` packages have it.
   *
   * @param options - Can limit how large the file is; see {@link ReadBytesOptions}.
   * @returns The chunks, in order. Reading can be stopped, and begun again with
   * another call. It rejects with a `RangeError` when the file has more than
   * `maxBytes` bytes, and may have given some of them by then.
   */
  stream?(options?: ReadBytesOptions): AsyncIterable<Uint8Array>;
}

/**
 * Opens zip archives, so that the parser can read zips without a zip library
 * of its own. `@shapefile-ts/zip-adapter-jszip`, `@shapefile-ts/zip-adapter-unzipit`,
 * `@shapefile-ts/zip-adapter-zip-js` and `@shapefile-ts/zip-adapter-fflate` each provide
 * one; write another for any library that can list an archive and read a
 * file of it.
 *
 * @example
 * ```ts
 * import type { ZipAdapter } from "@shapefile-ts/parser";
 *
 * const myZipAdapter: ZipAdapter = {
 *   async read(data) {
 *     const archive = await openArchive(data); // the library of your choice
 *     return archive.files
 *       .filter((file) => !file.isFolder)
 *       .map((file) => ({
 *         path: file.name,
 *         bytes: async ({ maxBytes = Infinity } = {}) => {
 *           if (file.size > maxBytes) {
 *             throw new RangeError(`${file.name} has more than ${maxBytes} bytes`);
 *           }
 *           return file.read();
 *         },
 *       }));
 *   },
 * };
 * ```
 */
export interface ZipAdapter {
  /**
   * Lists the files of an archive.
   *
   * @param data - The bytes of the archive.
   * @returns Every file, in the order of the archive's table of contents (its
   * central directory), without the entries that are folders. The content of a
   * file is read when its `bytes` is called, not before.
   *
   * With `maxBytes`, `bytes` should reject with a `RangeError` as soon as
   * there is more than that, before all of it is in memory. The size that an
   * archive states can be wrong. The parser also checks the size of what it
   * gets, so an adapter that ignores `maxBytes` works, but unpacks everything.
   * @throws When `data` is not a zip archive.
   */
  read(data: Uint8Array): Promise<readonly ZipEntry[]>;
  /**
   * Makes an archive of files. Optional: an adapter whose library only reads
   * archives has none, and then a zip cannot be written with it. See
   * {@link WritableZipAdapter}.
   *
   * @param files - The files, with paths that are all different.
   * @returns The bytes of a zip archive with exactly these files, in this
   * order, and no entries for folders. A library that keeps files by name may
   * move one whose name is a whole number, such as `2024`.
   */
  write?(files: readonly ZipFile[]): Promise<Uint8Array>;
}

/** A file to put in a zip archive. */
export interface ZipFile {
  /** The path of the file in the archive, with `/` between folders, such as `data/roads.shp`. */
  readonly path: string;
  /** The content of the file, uncompressed. */
  readonly bytes: Uint8Array;
}

/**
 * A {@link ZipAdapter} that also makes archives. `@shapefile-ts/zip-adapter-fflate`,
 * `@shapefile-ts/zip-adapter-jszip` and `@shapefile-ts/zip-adapter-zip-js` provide one;
 * `@shapefile-ts/zip-adapter-unzipit` does not, because unzipit only reads.
 *
 * @example
 * ```ts
 * import type { ZipAdapter, WritableZipAdapter } from "@shapefile-ts/parser";
 *
 * function canWrite(zip: ZipAdapter): zip is WritableZipAdapter {
 *   return zip.write !== undefined;
 * }
 * ```
 */
export interface WritableZipAdapter extends ZipAdapter {
  /**
   * Makes an archive of files.
   *
   * @param files - The files, with paths that are all different.
   * @returns The bytes of a zip archive with exactly these files, in this
   * order, and no entries for folders. A library that keeps files by name may
   * move one whose name is a whole number, such as `2024`.
   */
  write(files: readonly ZipFile[]): Promise<Uint8Array>;
}
