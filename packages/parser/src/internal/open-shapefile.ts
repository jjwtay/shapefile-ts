import type { Attributes } from "../dbf-types.js";
import type {
  CheckedOpenOptions,
  OpenShapefile,
  OpenShapefileOptions,
  RangeSource,
  RecordsOptions,
  ShapefileSources,
  Signal,
} from "../open-types.js";
import type { IsAttributes, ShapefileRecord } from "../set-types.js";
import type { Box, ShpRecord } from "../types.js";
import { BATCH, type FoundShapes, openShapes } from "./open-shapes.js";
import { openTable } from "./open-table.js";
import { requestsOf } from "./pieces.js";
import { checkSignal, rangeOf } from "./range.js";
import { readPrj } from "./read-prj.js";
import { attemptAsync } from "./reporter.js";
import { checkedRecord, compareCounts, projectOf } from "./read-shapefile.js";

/** More than any `.prj` or `.cpg` has. */
const SMALL_FILE_BYTES = 65_536;

async function readSmall(source: RangeSource | undefined): Promise<Uint8Array | undefined> {
  return source === undefined ? undefined : rangeOf(source)(0, SMALL_FILE_BYTES, null);
}

function checkBox([west, south, east, north]: Box): void {
  if (!(west <= east && south <= north)) {
    throw new RangeError(
      `A box is west, south, east and north: ${[west, south, east, north].join(", ")} is none`,
    );
  }
}

/** A list of records to read. Some of the shapes can be there already. */
type Asked = Pick<FoundShapes, "numbers"> & Partial<FoundShapes>;

/** The numbers in lists of at most {@link BATCH}. */
function* batchesOf(numbers: Iterable<number>, count: number): Generator<number[]> {
  let batch: number[] = [];
  for (const number of numbers) {
    if (!Number.isInteger(number) || number < 1 || number > count) {
      throw new RangeError(`There is no record ${number}. There are ${count}, from 1`);
    }
    batch.push(number);
    if (batch.length === BATCH) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length > 0) {
    yield batch;
  }
}

function* upTo(count: number): Generator<number> {
  for (let number = 1; number <= count; number += 1) {
    yield number;
  }
}

/**
 * Opens a shapefile to read only a part of it: some records, or those in a box.
 * Opening reads the headers, and everything else is read when it is asked for. When
 * nothing names the encoding of the text, it also reads the first 64 KB of the `.dbf`.
 *
 * The files can be bytes, a `Blob` or `File`, or functions that read a range, such
 * as from a server that answers range requests. A zip has to be unpacked first.
 *
 * @param sources - Where the files are read from. With a `.shx`, records are found
 * without reading those before them. With a `.qix` or an `.sbn`, those in a box are too.
 * @param options - What `readShapefile` takes, and which fields to read.
 * @returns The shapefile, with functions that read its records.
 * @throws A {@link ShapefileError} when a file is not of its kind, and what a
 * function of the application throws.
 *
 * @example
 * ```ts
 * import { openShapefile } from "@shapefile-ts/parser";
 *
 * const roads = await openShapefile({ shp, shx, dbf, cpg, prj, qix });
 * for await (const { shape, attributes } of roads.records({ box: [7, 46, 8, 47] })) {
 *   console.log(attributes["NAME"], shape?.type);
 * }
 * ```
 */
export async function openShapefile<A extends Attributes>(
  sources: ShapefileSources,
  options: CheckedOpenOptions<A>,
): Promise<OpenShapefile<A>>;
export async function openShapefile(
  sources: ShapefileSources,
  options?: OpenShapefileOptions,
): Promise<OpenShapefile>;
export async function openShapefile<A extends Attributes>(
  sources: ShapefileSources,
  options: OpenShapefileOptions & { readonly isAttributes?: IsAttributes<A> } = {},
): Promise<OpenShapefile> {
  const { shp, dbf } = sources;
  if (shp === undefined && dbf === undefined) {
    throw new TypeError("A shapefile needs a .shp or a .dbf");
  }
  const requests = requestsOf(options.requests);
  const [cpg, prjBytes, shapes] = await Promise.all([
    readSmall(sources.cpg),
    readSmall(sources.prj),
    shp === undefined ? undefined : openShapes({ ...sources, shp }, options, requests),
  ]);
  const openRows = async () =>
    dbf === undefined ? undefined : openTable({ ...sources, dbf }, cpg, options, requests);
  const table = shapes === undefined ? await openRows() : await attemptAsync(options, openRows);
  if (shapes !== undefined && table !== undefined) {
    compareCounts(shapes.count, table.count, options);
  }
  const prj = prjBytes === undefined ? undefined : readPrj(prjBytes);
  const project = shapes === undefined ? undefined : projectOf(options, prj);
  const count = Math.max(shapes?.count ?? 0, table?.count ?? 0);
  const { isAttributes } = options;

  /** Reads only the shapes of one list. */
  async function* readShapes(
    { numbers, read }: Asked,
    signal: Signal | null,
  ): AsyncGenerator<ShpRecord> {
    const shapeCount = shapes?.count ?? 0;
    const withShape = numbers.filter((number) => number <= shapeCount);
    const shapesRead = shapes?.shapes(withShape, project, signal, read);
    try {
      for (const number of numbers) {
        const shape = number <= shapeCount ? await shapesRead?.next() : undefined;
        checkSignal(signal);
        yield { number, shape: shape?.value ?? null };
      }
    } finally {
      await shapesRead?.return(undefined);
    }
  }

  /** Reads the records of one list. The shapes and rows that are there are read side by side. */
  async function* readBatch(
    { numbers, read }: Asked,
    signal: Signal | null,
  ): AsyncGenerator<ShapefileRecord> {
    const shapeCount = shapes?.count ?? 0;
    const rowCount = table?.count ?? 0;
    const withShape = numbers.filter((number) => number <= shapeCount);
    const withRow = numbers.filter((number) => number <= rowCount);
    const shapesRead = shapes?.shapes(withShape, project, signal, read);
    const rowsRead = table?.rows(withRow, signal);
    try {
      for (const number of numbers) {
        const [shape, row] = await Promise.all([
          number <= shapeCount ? shapesRead?.next() : undefined,
          number <= rowCount ? rowsRead?.next() : undefined,
        ]);
        const isDeleted = row !== undefined && row.value === undefined;
        if (!isDeleted) {
          const { attributes = table?.empty ?? {}, ...rest } = row?.value ?? { number };
          yield { ...rest, shape: shape?.value ?? null, attributes };
        }
      }
    } finally {
      await Promise.all([shapesRead?.return(undefined), rowsRead?.return(undefined)]);
    }
  }

  /** The records that are asked for, in lists. */
  async function* wantedOf({
    box,
    numbers,
    without = () => false,
    signal,
  }: RecordsOptions): AsyncGenerator<Asked> {
    if (box === undefined) {
      for (const batch of batchesOf(numbers ?? upTo(count), count)) {
        yield { numbers: batch.filter((number) => !without(number)) };
      }
      return;
    }
    checkBox(box);
    if (shapes !== undefined) {
      yield* shapes.within(box, { only: numbers && [...numbers], without }, signal ?? null);
    }
  }

  async function* shapesOnly(asked: RecordsOptions): AsyncGenerator<ShpRecord> {
    for await (const batch of wantedOf(asked)) {
      yield* readShapes(batch, asked.signal ?? null);
    }
  }

  async function* wholeRecords(asked: RecordsOptions): AsyncGenerator<ShapefileRecord> {
    const { signal } = asked;
    for await (const batch of wantedOf(asked)) {
      for await (const record of readBatch(batch, signal ?? null)) {
        const checked =
          isAttributes === undefined ? record : checkedRecord(record, isAttributes, options);
        if (checked !== undefined) {
          checkSignal(signal ?? null);
          yield checked;
        }
      }
    }
  }

  function records(
    asked: RecordsOptions & { readonly attributes: false },
  ): AsyncGenerator<ShpRecord>;
  function records(asked?: RecordsOptions): AsyncGenerator<ShapefileRecord>;
  function records(asked: RecordsOptions = {}): AsyncGenerator<ShpRecord> {
    return asked.attributes === false ? shapesOnly(asked) : wholeRecords(asked);
  }

  return {
    count,
    type: shapes?.header.type ?? null,
    box: shapes?.header.box ?? null,
    fields: table?.fields ?? [],
    ...(table?.encoding !== undefined && { encoding: table.encoding }),
    ...(prj !== undefined && { prj }),
    records,
    async record(number, { signal } = {}) {
      if (!Number.isInteger(number) || number < 1 || number > count) {
        return undefined;
      }
      const only = records({ numbers: [number], ...(signal !== undefined && { signal }) });
      for await (const record of only) {
        return record;
      }
      return undefined;
    },
  };
}
