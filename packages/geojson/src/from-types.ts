/** The types of the conversion from GeoJSON. */
import type { NamedShapefileInput, RecordInput, ShapeType } from "@shapefile-ts/parser";
import type { Feature, FeatureCollection, GeoJsonProperties, Geometry } from "geojson";

/** What {@link fromGeoJson} converts. */
export type GeoJsonInput =
  | FeatureCollection<Geometry | null, GeoJsonProperties>
  | Feature<Geometry | null, GeoJsonProperties>
  | Geometry;

/**
 * Why there is a {@link FromGeoJsonReport}.
 *
 * - `severalKinds`: there are several kinds of geometries. Each gets its own shapefile.
 * - `splitCollection`: a `GeometryCollection` becomes a record for each member.
 * - `noPositions`: the geometry is empty. It becomes a null shape.
 * - `missingZ`: some positions of the geometry have Z, and others have not. They get 0.
 * - `nestedValue`: a property is a list or an object. It is written as JSON.
 * - `leftOutId`: a feature has an `id` that is not the number of its record. See `idField`.
 * - `otherCrs`: the file names a coordinate system other than WGS 84, as before RFC 7946.
 */
export type FromGeoJsonReportReason =
  | "severalKinds"
  | "splitCollection"
  | "noPositions"
  | "missingZ"
  | "nestedValue"
  | "leftOutId"
  | "otherCrs";

/** Something that a shapefile has in another way, or not at all. */
export interface FromGeoJsonReport {
  readonly reason: FromGeoJsonReportReason;
  /** The place of the feature in the list, from 0. Left out for what is not about one feature. */
  readonly feature?: number;
  /** What it is, for people. */
  readonly message: string;
}

/** How {@link fromGeoJson} converts. */
export interface FromGeoJsonOptions {
  /**
   * The path of the shapefile, without an extension. With several kinds of
   * geometries, each has its kind after it, such as `features_point`.
   *
   * @defaultValue `"features"`
   */
  readonly path?: string;
  /** The coordinate system of the positions in WKT. WGS 84 without it, as in RFC 7946. */
  readonly prj?: string;
  /** Puts the `id` of each feature into a field with this name. */
  readonly idField?: string;
  /** Called for all that a shapefile has in another way, or not at all. */
  readonly onReport?: (report: FromGeoJsonReport) => void;
}

/** A shapefile made of GeoJSON, for `writeShapefile` or `writeShapefiles`. */
export interface GeoJsonShapefile extends NamedShapefileInput {
  /** The kind of its shapes, or `null` when no feature has a geometry. */
  readonly type: ShapeType | null;
  readonly prj: string;
  readonly records: readonly RecordInput[];
}
