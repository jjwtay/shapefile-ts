/** The types of the conversion to GeoJSON. */
import type { Attributes, PolygonsOptions } from "@shapefile-ts/parser";
import type { Feature, FeatureCollection, Geometry } from "geojson";

/**
 * Why there is a {@link GeoJsonReport}.
 *
 * - `notANumber`: a position is not a number, which JSON does not have. It is
 *   left out, or only its Z.
 * - `tooShort`: a line has fewer than two positions, or a ring fewer than four. It
 *   is left out.
 * - `notDegrees`: the positions are not all in degrees, as GeoJSON needs them.
 *   They are given as they are. Convert them while reading, with `projectFrom`.
 */
export type GeoJsonReportReason = "notANumber" | "tooShort" | "notDegrees";

/** Something that GeoJSON cannot have. */
export interface GeoJsonReport {
  readonly reason: GeoJsonReportReason;
  /** The number of the record, from 1. Left out for what is not about one record. */
  readonly record?: number;
  readonly message: string;
}

/** How {@link toGeoJson} converts. */
export interface ToGeoJsonOptions extends PolygonsOptions {
  /** Called for all that is left out, and for positions that are not in degrees. */
  readonly onReport?: (report: GeoJsonReport) => void;
}

/** The attributes as JSON has them: a `bigint` is text. */
export type JsonAttributes<A extends Attributes = Attributes> = {
  readonly [K in keyof A]: A[K] extends infer V ? (V extends bigint ? string : V) : never;
};

/** A record as a feature. */
export interface ShapefileFeature<A extends Attributes = Attributes> extends Feature<
  Geometry | null,
  JsonAttributes<A>
> {
  /** The number of the record, from 1. */
  id: number;
}

/** A shapefile as features. */
export interface ShapefileFeatures<A extends Attributes = Attributes> extends FeatureCollection<
  Geometry | null,
  JsonAttributes<A>
> {
  features: ShapefileFeature<A>[];
}
