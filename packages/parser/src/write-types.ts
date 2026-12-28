/** The types of what is written. */
import type { AttributeValue } from "./dbf-types.js";
import type { ErrorOptions } from "./report-types.js";
import type {
  MultiPatchShape,
  MultiPointShape,
  PointShape,
  PolygonShape,
  PolygonsOptions,
  PolylineShape,
  Project,
  ShapeType,
} from "./types.js";
import type { WritableZipAdapter, ZipEntry } from "./zip-types.js";

/** A shape to write: one that was read, or the same without its box, which is worked out. */
export type ShapeInput =
  | PointShape
  | Omit<MultiPointShape, "box">
  | Omit<PolylineShape, "box">
  | Omit<PolygonShape, "box">
  | Omit<MultiPatchShape, "box">;

/** How {@link writeShp} writes. */
export interface WriteShpOptions extends ErrorOptions, PolygonsOptions {
  /**
   * The kind of the shapes. Without it, that of the first one. A file has only one
   * kind, so a shape of another is an error.
   */
  readonly type?: ShapeType | null;
  /** Converts every position. Z and M stay as they are. */
  readonly project?: Project;
}

/** What {@link writeShp} gives. */
export interface WrittenShp {
  readonly shp: Uint8Array;
  /** Where each record is in the `.shp`. */
  readonly shx: Uint8Array;
}

/** A field to write. What is left out is worked out from the values. */
export interface FieldInput {
  /** The name of the attribute. It is made shorter when it has more than 10 bytes. */
  readonly name: string;
  /** `C` for text, `N` or `F` for numbers, `D` for dates and `L` for booleans. */
  readonly type?: string;
  /** How many bytes each value has: at most 254. */
  readonly width?: number;
  /** How many of them are after the decimal point. */
  readonly decimals?: number;
}

/** The attributes of a record to write. One that is missing or `undefined` is empty. */
export type AttributesInput = Readonly<Record<string, AttributeValue | undefined>>;

/** A row to write. */
export interface RowInput {
  readonly attributes?: AttributesInput;
  /** Writes the row as a deleted one. */
  readonly deleted?: boolean;
}

/** A table to write. */
export interface TableInput {
  /** The fields, in their order. Without them, all attributes that a record has. */
  readonly fields?: readonly FieldInput[];
  readonly records: Iterable<RowInput>;
}

/** How {@link writeDbf} writes. */
export interface WriteDbfOptions extends ErrorOptions {
  /** The day that the file says it was changed on, such as `2026-12-28`. Today without it. */
  readonly date?: string;
}

/** A field that has another name in the file. */
export interface RenamedField {
  readonly from: string;
  readonly to: string;
}

/** What {@link writeDbf} gives. */
export interface WrittenDbf {
  readonly dbf: Uint8Array;
  /** Says that the text is in UTF-8. */
  readonly cpg: Uint8Array;
  /** The fields whose name had to be changed. */
  readonly renamed: readonly RenamedField[];
}

/** A record to write: a shape and its attributes. */
export interface RecordInput extends RowInput {
  readonly shape?: ShapeInput | null;
}

/** A shapefile to write. One that was read is one too. */
export interface ShapefileInput {
  /** The kind of the shapes. Without it, that of the first one. */
  readonly type?: ShapeType | null;
  /** The fields, in their order. Without them, all attributes that a record has. */
  readonly fields?: readonly FieldInput[];
  /** The coordinate system in WKT, as ArcGIS writes it. */
  readonly prj?: string;
  /** The records. They get the numbers of their order. */
  readonly records: Iterable<RecordInput>;
}

/** How {@link writeShapefile} writes. */
export interface WriteShapefileOptions extends WriteDbfOptions, Omit<WriteShpOptions, "type"> {
  /**
   * Also writes a `.qix`, with which `openShapefile`, GDAL and MapServer find the
   * records in a box without looking at all of them.
   *
   * @defaultValue `false`
   */
  readonly qix?: boolean;
}

/** The content of the files of a shapefile. Without shapes there is no `shp` and no `shx`. */
export interface WrittenFiles {
  readonly shp?: Uint8Array;
  readonly shx?: Uint8Array;
  readonly dbf: Uint8Array;
  readonly cpg: Uint8Array;
  readonly prj?: Uint8Array;
  /** With the option `qix`. */
  readonly qix?: Uint8Array;
}

/** What {@link writeShapefile} gives. */
export interface WrittenShapefile {
  /** The content of each file, by its extension. */
  readonly files: WrittenFiles;
  /** The fields whose name had to be changed. */
  readonly renamed: readonly RenamedField[];
}

/** One of several shapefiles to write. */
export interface NamedShapefileInput extends ShapefileInput {
  /** The path of its files without the extension, such as `data/roads`. */
  readonly path: string;
  /**
   * Other files to put beside it, such as the `.shp.xml`. An index of what was read,
   * such as a `.qix`, is left out, since it would not fit.
   */
  readonly files?: readonly ZipEntry[];
}

/** How {@link writeShapefiles} writes. */
export interface WriteShapefilesOptions extends WriteShapefileOptions {
  /** Makes the zip. That of unzipit cannot: it only reads. */
  readonly zip: WritableZipAdapter;
}
