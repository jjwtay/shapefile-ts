/** What the functions of several libraries have in common. */
import { unzipSync } from "fflate";

/** The bytes in an `ArrayBuffer` of their own. */
export const bufferOf = (bytes) => bytes?.slice().buffer;
export const textOf = (bytes) =>
  bytes === undefined ? undefined : new TextDecoder().decode(bytes);

/** The files in a zip, or an object with names, as one set of files for each shapefile. */
export function setsOf(files) {
  const sets = {};
  for (const [path, bytes] of Object.entries(files)) {
    const [, name, extension] = /^(.*)\.(\w+)$/.exec(path);
    (sets[name] ??= {})[extension.toLowerCase()] =
      typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  }
  return Object.values(sets).filter(({ shp }) => shp !== undefined);
}
export const setsOfZip = (bytes) => setsOf(unzipSync(bytes));
