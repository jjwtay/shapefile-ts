import type { Attributes, ReadDbfOptions } from "../dbf-types.js";
import type {
  IsAttributes,
  ReadShapefileOptions,
  Shapefile,
  ShapefileFiles,
  ShapefileRecord,
} from "../set-types.js";
import type { Box, Project, Shp } from "../types.js";
import { readTable, type Table } from "./read-dbf.js";
import { readPrj } from "./read-prj.js";
import { readShp } from "./read-shp.js";
import { attempt, reporter } from "./reporter.js";

/** The options with a check of the attributes. */
export type CheckedOptions<A extends Attributes> = ReadShapefileOptions & {
  readonly isAttributes?: IsAttributes<A>;
};

/** The function that converts positions, if there is one. */
export function projectOf(
  options: ReadShapefileOptions,
  prj: string | undefined,
): Project | undefined {
  return options.project ?? options.projectFrom?.(prj);
}

/** The box around all shapes that were converted. */
function boxAround({ records }: Shp): Box | null {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { shape } of records) {
    if (shape !== null) {
      const [w, s, e, n] =
        shape.type === "point" ? [shape.x, shape.y, shape.x, shape.y] : shape.box;
      if (shape.type !== "point" || (Number.isFinite(w) && Number.isFinite(s))) {
        west = Math.min(west, w);
        south = Math.min(south, s);
        east = Math.max(east, e);
        north = Math.max(north, n);
      }
    }
  }
  return west <= east ? [west, south, east, north] : null;
}

/** Reports when there are not as many rows as shapes. */
export function compareCounts(shapes: number, rows: number, options: ReadShapefileOptions): void {
  if (shapes !== rows) {
    const [reason, file] =
      shapes > rows ? (["missingAttributes", "dbf"] as const) : (["missingShape", "shp"] as const);
    reporter(options, file, 0).report(
      reason,
      `There are ${shapes} shapes and ${rows} rows of attributes`,
    );
  }
}

/** Puts the shapes and the rows together by their numbers. */
function joined(
  shp: Shp | undefined,
  table: Table | undefined,
  options: ReadShapefileOptions,
): ShapefileRecord[] {
  const shapes = shp?.records ?? [];
  const rowCount = table?.rowCount ?? 0;
  if (table !== undefined && shp !== undefined) {
    compareCounts(shapes.length, rowCount, options);
  }
  const rows = new Map(table?.dbf.records.map((record) => [record.number, record]));
  const empty: Attributes = Object.fromEntries(table?.names.map((name) => [name, null]) ?? []);
  const records: ShapefileRecord[] = [];
  for (let number = 1; number <= Math.max(shapes.length, rowCount); number += 1) {
    const row = rows.get(number);
    const shape = shapes[number - 1]?.shape ?? null;
    if (row !== undefined) {
      records.push({ ...row, shape });
    } else if (number > rowCount) {
      records.push({ number, shape, attributes: empty });
    }
    // Otherwise its row is deleted, and the shape with it.
  }
  return records;
}

/** The record with the type of its attributes, or nothing when they are not as expected. */
export function checkedRecord<A extends Attributes>(
  record: ShapefileRecord,
  isAttributes: IsAttributes<A>,
  options: ReadShapefileOptions,
): ShapefileRecord<A> | undefined {
  const { attributes, number } = record;
  if (isAttributes(attributes)) {
    return { ...record, attributes };
  }
  const { fail } = reporter(options, "dbf", 0, number);
  attempt(options, () => fail("unexpectedAttributes", "its attributes are not as expected"));
  return undefined;
}

/**
 * Reads the files of one shapefile, and puts the shapes and their attributes
 * together. {@link readShapefiles} finds the files, also in a zip.
 *
 * @param files - The content of the files. Without a `.dbf` there are no
 * attributes, and without a `.shp` no shapes.
 * @param options - How to read them, a function that converts positions, and
 * `isAttributes`, which gives the attributes a type and checks it.
 * @returns The shapefile. Rows that are deleted are left out with their shapes.
 * @throws A {@link ShapefileError} when a file cannot be read. With
 * `errors: "report"` only when it is the `.shp`, or there is no other.
 *
 * @example
 * ```ts
 * import { readShapefile } from "@shapefile-ts/parser";
 *
 * const { records } = readShapefile({ shp, dbf, cpg, prj });
 * records[0]; // { number: 1, shape: { type: "point", x, y }, attributes: { NAME: "Bern" } }
 * ```
 */
export function readShapefile<A extends Attributes>(
  files: ShapefileFiles,
  options: ReadShapefileOptions & { readonly isAttributes: IsAttributes<A> },
): Shapefile<A>;
export function readShapefile(files: ShapefileFiles, options?: ReadShapefileOptions): Shapefile;
export function readShapefile<A extends Attributes>(
  files: ShapefileFiles,
  options: CheckedOptions<A> = {},
): Shapefile<Attributes> {
  if (files.shp === undefined && files.dbf === undefined) {
    throw new TypeError("A shapefile needs a .shp or a .dbf");
  }
  const { errors = "throw", onReport, isAttributes } = options;
  const common = { errors, ...(onReport !== undefined && { onReport }) };
  const prj = files.prj === undefined ? undefined : readPrj(files.prj);
  const project = files.shp === undefined ? undefined : projectOf(options, prj);
  const shp =
    files.shp === undefined
      ? undefined
      : readShp(files.shp, { ...common, ...(project !== undefined && { project }) });

  const { dbf } = files;
  const dbfOptions: ReadDbfOptions = {
    ...options,
    ...(files.cpg !== undefined && { cpg: files.cpg }),
    ...(files.dbt !== undefined && { dbt: files.dbt }),
    ...(files.fpt !== undefined && { fpt: files.fpt }),
  };
  const read = () => (dbf === undefined ? undefined : readTable(dbf, dbfOptions));
  const table = shp === undefined ? read() : attempt(options, read);

  const records = joined(shp, table, options);
  return {
    type: shp?.header.type ?? null,
    box: shp === undefined ? null : project === undefined ? shp.header.box : boxAround(shp),
    fields: table?.dbf.fields ?? [],
    ...(table !== undefined && { encoding: table.dbf.encoding }),
    ...(prj !== undefined && { prj }),
    records:
      isAttributes === undefined
        ? records
        : records.flatMap((record) => checkedRecord(record, isAttributes, options) ?? []),
  };
}
