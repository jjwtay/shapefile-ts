import type { Attributes } from "../dbf-types.js";
import type {
  CheckedOpenOptions,
  NamedOpenShapefile,
  OpenableFile,
  OpenShapefileOptions,
} from "../open-types.js";
import type { ShapefileReport } from "../report-types.js";
import type { IsAttributes } from "../set-types.js";
import { findSets } from "./find-sets.js";
import { openShapefile } from "./open-shapefile.js";
import { nameOfPath, onFailure, reportWithPath } from "./with-paths.js";

const READ = ["shp", "shx", "dbf", "dbt", "fpt", "cpg", "prj", "qix", "sbn"];

/**
 * Opens all shapefiles in a list of files, such as those that were dropped on a web
 * page, to read only a part of them. Files belong together by their names. See
 * {@link openShapefile}.
 *
 * @param files - The files.
 * @param options - What {@link openShapefile} takes.
 * @returns The shapefiles, in the order of the files.
 * @throws A {@link ShapefileError} with the `path` of a file that is not of its
 * kind, unless `errors` is `"report"`.
 *
 * @example
 * ```ts
 * import { openShapefiles } from "@shapefile-ts/parser";
 *
 * const [roads] = await openShapefiles(input.files ?? []);
 * const first = await roads?.record(1);
 * ```
 */
export async function openShapefiles<A extends Attributes>(
  files: Iterable<OpenableFile>,
  options: CheckedOpenOptions<A>,
): Promise<readonly NamedOpenShapefile<A>[]>;
export async function openShapefiles(
  files: Iterable<OpenableFile>,
  options?: OpenShapefileOptions,
): Promise<readonly NamedOpenShapefile[]>;
export async function openShapefiles<A extends Attributes>(
  files: Iterable<OpenableFile>,
  options: OpenShapefileOptions & { readonly isAttributes?: IsAttributes<A> } = {},
): Promise<readonly NamedOpenShapefile[]> {
  const sets = findSets(
    Array.from(files, (file) => ("path" in file ? file : { path: file.name, source: file })),
  );
  const opened = await Promise.all(
    sets.map(async ({ path, byExtension }) => {
      const sources = Object.fromEntries(
        READ.flatMap((extension) => {
          const file = byExtension.get(extension);
          return file === undefined ? [] : [[extension, file.source]];
        }),
      );
      const onReport = (report: ShapefileReport): void =>
        reportWithPath(byExtension, options, report);
      try {
        const shapefile = await openShapefile(sources, { ...options, onReport });
        return [{ name: nameOfPath(path), path, ...shapefile }];
      } catch (error) {
        onFailure(byExtension, options, error);
        return [];
      }
    }),
  );
  return opened.flat();
}
