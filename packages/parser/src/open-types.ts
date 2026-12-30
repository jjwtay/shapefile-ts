/** The types of shapefiles that are read in parts. */
import type { Attributes, DbfField } from "./dbf-types.js";
import type { IsAttributes, ReadShapefileOptions, ShapefileRecord } from "./set-types.js";
import type { Box, ShapeType, ShpRecord } from "./types.js";

/** The `AbortSignal` of the platform. */
export type Signal = typeof globalThis extends { AbortSignal: { prototype: infer T } }
  ? T
  : { readonly aborted: boolean };

/**
 * Reads `length` bytes from `offset`, such as with a range request of HTTP. Gives
 * fewer only where the file ends. `signal` is that of the application, or `null`.
 */
export type ReadRange = (
  offset: number,
  length: number,
  signal: Signal | null,
) => Promise<Uint8Array | ArrayBufferLike>;

/** What is used of a `Blob` or a `File`. */
export interface BlobSource {
  readonly size: number;
  slice(start: number, end: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

/** Where a file is read from: its bytes, a `Blob` or `File`, or a function. */
export type RangeSource = Uint8Array | ArrayBufferLike | BlobSource | ReadRange;

/** The files of a shapefile that is read in parts. One of `shp` and `dbf` is needed. */
export interface ShapefileSources {
  readonly shp?: RangeSource;
  /** Where each record is. Without it, all of the `.shp` is walked through once to open it. */
  readonly shx?: RangeSource;
  readonly dbf?: RangeSource;
  /** The memos of a table of dBase. */
  readonly dbt?: RangeSource;
  /** The memos of a table of FoxPro. */
  readonly fpt?: RangeSource;
  /** Names the encoding of the text. */
  readonly cpg?: RangeSource;
  /** The coordinate system. */
  readonly prj?: RangeSource;
  /** Which records are where, so that finding those in a box does not look at all of them. */
  readonly qix?: RangeSource;
  /** The same of ArcGIS. It is used when there is no `.qix`. The `.sbx` is not needed. */
  readonly sbn?: RangeSource;
}

/**
 * How the parts of a file are asked for. The defaults are for a disk and a near server.
 * For one that takes long to answer, larger values are faster.
 */
export interface RequestOptions {
  /**
   * Parts with at most this many bytes between them come with one request, which reads
   * those bytes too.
   *
   * @defaultValue `16384`
   */
  readonly maxGap?: number;
  /**
   * How many requests for the same file can be made at the same time.
   *
   * @defaultValue `4`
   */
  readonly atOnce?: number;
}

/** How {@link openShapefile} reads. */
export interface OpenShapefileOptions extends ReadShapefileOptions {
  /** The names of the fields to read. All of them without it. */
  readonly fields?: readonly string[];
  /** How the parts of the files are asked for. */
  readonly requests?: RequestOptions;
}

/** Which records to read. */
export interface RecordsOptions {
  /**
   * Only those whose box touches this one. It is in the coordinates of the file,
   * before `project`. Shapes that only come near can be among them: a box is
   * larger than its shape.
   */
  readonly box?: Box;
  /** Only those with these numbers, in this order. */
  readonly numbers?: Iterable<number>;
  /**
   * Leaves out the records for whose number it says `true`, without reading them. For those
   * that you have already, such as when a map has moved a little.
   */
  readonly without?: (number: number) => boolean;
  /**
   * `false` gives only the shapes, and reads nothing of the `.dbf`. That is less to read,
   * such as for drawing. Only the `.dbf` says which records are deleted, so those are among
   * them, and `isAttributes` is not asked.
   *
   * @defaultValue `true`
   */
  readonly attributes?: boolean;
  /** Stops the reading. The iteration then throws the reason of the signal. */
  readonly signal?: Signal;
}

/** A shapefile that is read in parts. */
export interface OpenShapefile<A extends Attributes = Attributes> {
  /** How many records there are, with those that are deleted. */
  readonly count: number;
  /** The kind of the shapes. `null` when there is no `.shp`, or only null shapes. */
  readonly type: ShapeType | null;
  /** The box around all shapes, as the `.shp` states it: before `project`. */
  readonly box: Box | null;
  /** The fields that are read. */
  readonly fields: readonly DbfField[];
  /**
   * The encoding of the text. When nothing names it, it is a guess if the first
   * 64 KB of the `.dbf` are clearly Cyrillic or Greek, and left out otherwise. Then
   * each value is UTF-8 when it can be, and Windows-1252 otherwise.
   */
  readonly encoding?: string;
  /** The coordinate system in WKT, from the `.prj`. */
  readonly prj?: string;
  /** Reads only shapes one after the other, while you iterate. */
  records(options: RecordsOptions & { readonly attributes: false }): AsyncIterable<ShpRecord>;
  /** Reads records one after the other, while you iterate. */
  records(
    options?: RecordsOptions & { readonly attributes?: true },
  ): AsyncIterable<ShapefileRecord<A>>;
  /** Reads one record by its number, from 1. `undefined` when there is none, or it is deleted. */
  record(
    number: number,
    options?: Pick<RecordsOptions, "signal">,
  ): Promise<ShapefileRecord<A> | undefined>;
}

/** One of several shapefiles that are read in parts. */
export interface NamedOpenShapefile<A extends Attributes = Attributes> extends OpenShapefile<A> {
  /** The name of its files, without folders and extension, such as `roads`. */
  readonly name: string;
  /** The same with the folders, such as `data/roads`. */
  readonly path: string;
}

/** A file for {@link openShapefiles}: a `File`, or a path with where it is read from. */
export type OpenableFile =
  | (BlobSource & { readonly name: string })
  | { readonly path: string; readonly source: RangeSource };

/** The options with a function that gives the attributes a type. */
export interface CheckedOpenOptions<A extends Attributes> extends OpenShapefileOptions {
  readonly isAttributes: IsAttributes<A>;
}
