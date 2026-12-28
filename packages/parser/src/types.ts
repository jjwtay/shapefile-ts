/** The types of what is read from a `.shp`. */

/** West, south, east and north: x first, whatever the `.prj` says. */
export type Box = readonly [west: number, south: number, east: number, north: number];

/** The smallest and the largest value. */
export type Range = readonly [min: number, max: number];

/** The kind of the shapes of a file. Whether they have Z and M is not part of it. */
export type ShapeType = "point" | "multipoint" | "polyline" | "polygon" | "multipatch";

/** The header of a `.shp`. */
export interface ShpHeader {
  /** The number of the shape type in the file, such as 15 for a polygon with Z. */
  readonly code: number;
  /** The kind of the shapes, or `null` for a file that only has null shapes. */
  readonly type: ShapeType | null;
  /** The box around all shapes, as the file states it: before `project`. */
  readonly box: Box;
  /** The range of Z, as the file states it, when its type has Z. */
  readonly zRange?: Range;
  /** The range of M, as the file states it, when its type can have M. */
  readonly mRange?: Range;
}

/** A single position. */
export interface PointShape {
  readonly type: "point";
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  /** The measure. Left out when the file has none, or says "no data". */
  readonly m?: number;
}

/** What all shapes with several positions have. */
export interface Positions {
  /** The box around the shape, as the file states it, or of the converted positions with `project`. */
  readonly box: Box;
  /** x and y of each position, one after the other: `[x0, y0, x1, y1, ...]`. */
  readonly positions: Float64Array;
  /** Z of each position. */
  readonly z?: Float64Array;
  /** M of each position, `NaN` where the file says "no data". Left out when no position has one. */
  readonly m?: Float64Array;
}

/** Several positions that are not connected. */
export interface MultiPointShape extends Positions {
  readonly type: "multipoint";
}

/** One or more lines. */
export interface PolylineShape extends Positions {
  readonly type: "polyline";
  /** The index of the first position of each line. A line ends where the next one begins. */
  readonly parts: Uint32Array;
}

/** The rings of one or more polygons. {@link polygonsOf} tells which belong together. */
export interface PolygonShape extends Positions {
  readonly type: "polygon";
  /** The index of the first position of each ring. A ring ends where the next one begins. */
  readonly parts: Uint32Array;
}

/** What a part of a {@link MultiPatchShape} is. */
export type PatchKind =
  | "triangleStrip"
  | "triangleFan"
  | "outerRing"
  | "innerRing"
  | "firstRing"
  | "ring";

/** The surface of something in three dimensions, such as a building. */
export interface MultiPatchShape extends Positions {
  readonly type: "multipatch";
  /** The index of the first position of each part. A part ends where the next one begins. */
  readonly parts: Uint32Array;
  /** What each part is. */
  readonly kinds: readonly PatchKind[];
  readonly z: Float64Array;
}

/** A shape: `type` tells which. */
export type Shape = PointShape | MultiPointShape | PolylineShape | PolygonShape | MultiPatchShape;

/** A record of a `.shp`. */
export interface ShpRecord {
  /**
   * The number of the record, from 1: its place in the file, by which the
   * attributes in the `.dbf` belong to it.
   */
  readonly number: number;
  /** The shape, or `null` when the record has none, or one that cannot be read. */
  readonly shape: Shape | null;
}

/** The content of a `.shp`. */
export interface Shp {
  readonly header: ShpHeader;
  /** Every record, in the order of the file. */
  readonly records: readonly ShpRecord[];
}

/**
 * Why there is a {@link ShpReport} or a {@link ShapefileError}. The first four
 * are errors, and the others are repaired, or read as they are.
 *
 * - `notShapefile`: it is not a `.shp`. Always thrown.
 * - `unknownType`: the shape has a type that does not exist.
 * - `invalidRecord`: the counts or offsets of the record cannot be right.
 * - `cutOff`: the file ends within a record. The records before it are given.
 * - `wrongVersion`: the header has another version than 1000.
 * - `wrongLength`: the header states another length than the file has.
 * - `otherType`: the shape has another type than the file. It is given as it is.
 * - `emptyPart`: a part has no positions. It is left out.
 * - `noPoints`: the shape has no positions, or no parts. It is given as `null`.
 * - `notANumber`: a position is not a number. A point is given as `null`, and
 *   other shapes as they are.
 */
export type ShpReportReason =
  | "notShapefile"
  | "unknownType"
  | "invalidRecord"
  | "cutOff"
  | "wrongVersion"
  | "wrongLength"
  | "otherType"
  | "emptyPart"
  | "noPoints"
  | "notANumber";

/** Something in a file that is not as it should be. */
export interface ShpReport {
  /** Why. A later version can add reasons, so handle one that you do not know as well. */
  readonly reason: ShpReportReason | (string & {});
  /** The number of the record, from 1. Left out for the file as a whole. */
  readonly record?: number;
  /** Where the record, or the file, begins, in bytes. */
  readonly offset: number;
  /** What it is, for people. */
  readonly message: string;
}

/** Converts a position, such as with `proj4`. x comes first, before and after. */
export type Project = (x: number, y: number) => readonly [x: number, y: number];

/** How {@link readShp} reads. */
export interface ReadShpOptions {
  /**
   * What happens to a record that cannot be read: `"throw"` throws a
   * {@link ShapefileError}, and `"report"` gives the record without a shape and
   * tells `onReport`.
   *
   * @defaultValue `"throw"`
   */
  readonly errors?: "throw" | "report";
  /** Called for all that is repaired or left out, whatever `errors` is. */
  readonly onReport?: (report: ShpReport) => void;
  /** Converts every position. Z and M stay as they are. */
  readonly project?: Project;
}

/** How {@link polygonsOf} finds the holes. */
export interface PolygonsOptions {
  /**
   * `"trust"` goes by the winding: a clockwise ring is the outside of a polygon,
   * and the others are holes. Where that cannot be right, since a hole is in no
   * ring, it tries the other way round. `"ignore"` goes only by which ring is in
   * which, for files with a hole that winds as its polygon does. It would make a
   * hole of a polygon that lies upon another one.
   *
   * @defaultValue `"trust"`
   */
  readonly winding?: "trust" | "ignore";
}
