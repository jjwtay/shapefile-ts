/** The types of what is read from a `.shp`. */
import type { ErrorOptions } from "./report-types.js";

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
 * Converts a position, such as with `proj4`, and gives a list with x and y. x comes
 * first, before and after. A position without one, or with `NaN`, is reported as
 * `notANumber`.
 */
export type Project = (x: number, y: number) => readonly number[];

/** How {@link readShp} reads. */
export interface ReadShpOptions extends ErrorOptions {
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
