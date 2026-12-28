/** The types of whole shapefiles: the shapes with their attributes. */
import type { AttributeOptions, Attributes, DbfField } from "./dbf-types.js";
import type { Box, Project, Shape, ShapeType } from "./types.js";
import type { ZipAdapter, ZipEntry, ZipFile } from "./zip-types.js";

/** A shape with its attributes. */
export interface ShapefileRecord<A extends Attributes = Attributes> {
  /** The number of the record, from 1: its place in the files. */
  readonly number: number;
  /** Whether its row in the `.dbf` is deleted. Only with `deleted: "mark"`. */
  readonly deleted?: true;
  /** The shape, or `null` when there is none, or one that cannot be read. */
  readonly shape: Shape | null;
  /** The attributes, by the names of the fields. Empty without a `.dbf`. */
  readonly attributes: A;
}

/** A shapefile. */
export interface Shapefile<A extends Attributes = Attributes> {
  /** The kind of the shapes. `null` when there is no `.shp`, or only null shapes. */
  readonly type: ShapeType | null;
  /**
   * The box around all shapes, as the `.shp` states it, or of the converted
   * positions. `null` when there is no `.shp`, or nothing in it was converted.
   */
  readonly box: Box | null;
  /** The fields of the `.dbf`. */
  readonly fields: readonly DbfField[];
  /** The encoding that the text was read with. Left out without a `.dbf`. */
  readonly encoding?: string;
  /** The coordinate system in WKT, from the `.prj`. */
  readonly prj?: string;
  readonly records: readonly ShapefileRecord<A>[];
}

/** One of several shapefiles, such as of a zip. */
export interface NamedShapefile<A extends Attributes = Attributes> extends Shapefile<A> {
  /** The name of its files, without folders and extension, such as `roads`. */
  readonly name: string;
  /** The same with the folders, such as `data/roads`. */
  readonly path: string;
  /** Its files that were not read, such as the `.shp.xml`. */
  readonly files: readonly ZipEntry[];
}

/** The content of the files of a shapefile. One of `shp` and `dbf` is needed. */
export interface ShapefileFiles {
  readonly shp?: Uint8Array | ArrayBufferLike;
  readonly dbf?: Uint8Array | ArrayBufferLike;
  /** The memos of a table of dBase. */
  readonly dbt?: Uint8Array | ArrayBufferLike;
  /** The memos of a table of FoxPro. */
  readonly fpt?: Uint8Array | ArrayBufferLike;
  /** Names the encoding of the text. */
  readonly cpg?: Uint8Array | ArrayBufferLike;
  /** The coordinate system. */
  readonly prj?: Uint8Array | ArrayBufferLike;
}

/** Tells whether the attributes of a record are of the type `A`. */
export type IsAttributes<A extends Attributes> = (attributes: Attributes) => attributes is A;

/** How {@link readShapefile} reads. */
export interface ReadShapefileOptions extends AttributeOptions {
  /** Converts every position. Z and M stay as they are. */
  readonly project?: Project;
  /**
   * Makes the function that converts positions from the text of the `.prj`, such
   * as with `proj4`. It gets `undefined` when there is none, and can give
   * `undefined` to leave the positions as they are. Not used with `project`.
   */
  readonly projectFrom?: (prj: string | undefined) => Project | undefined;
}

/** How {@link readShapefiles} reads. */
export interface ReadShapefilesOptions extends ReadShapefileOptions {
  /** Opens zips. `@shapefile-ts/zip-adapter-fflate` and others are such adapters. */
  readonly zip?: ZipAdapter;
  /**
   * The most bytes that each file in a zip can have, uncompressed. Zip can make a
   * file about 1,000 times smaller, so a small zip could otherwise use up all
   * memory. Set it lower where strangers send files.
   *
   * @defaultValue `500_000_000`
   */
  readonly maxBytes?: number;
}

/** A file as a web page gets it, from an `<input>` or when it is dropped: a `File`. */
export interface NamedFile {
  readonly name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** A file with its name: its bytes, a function that reads them, or a `File`. */
export type SourceFile = ZipEntry | ZipFile | NamedFile;
