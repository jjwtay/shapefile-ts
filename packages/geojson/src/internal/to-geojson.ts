import type { Attributes, Shapefile, ShapefileRecord } from "@shapefile-ts/parser";

import type {
  JsonAttributes,
  ShapefileFeature,
  ShapefileFeatures,
  ToGeoJsonOptions,
} from "../types.js";
import { geometryOf } from "./geometry.js";

/** Files in degrees can be a little beyond 180 and 90, from rounding. */
const TOLERANCE = 0.001;
/** What a property is that was assigned. */
const PLAIN = { configurable: true, enumerable: true, writable: true };

/** Whether the values are those of `A` once each `bigint` is text, which they are by then. */
function isJson<A extends Attributes>(
  values: Readonly<Record<string, unknown>>,
): values is JsonAttributes<A> {
  for (const name in values) {
    if (typeof values[name] === "bigint") {
      return false;
    }
  }
  return true;
}

function propertiesOf<A extends Attributes>(attributes: A): JsonAttributes<A> {
  // Assigned, since a list of pairs for each record is slow.
  const values: Record<string, unknown> = {};
  for (const name of Object.keys(attributes)) {
    const attribute = attributes[name];
    const value = typeof attribute === "bigint" ? String(attribute) : attribute;
    if (name === "__proto__") {
      // Assigning it would set the prototype.
      Object.defineProperty(values, name, { value, ...PLAIN });
    } else {
      values[name] = value;
    }
  }
  if (!isJson<A>(values)) {
    throw new TypeError("An attribute is not a value of JSON");
  }
  return values;
}

/**
 * Converts one record to a feature of GeoJSON, as {@link toGeoJson} does for all.
 *
 * @param record - A record of a shapefile.
 * @param options - How to sort the rings, and `onReport`.
 * @returns The feature, with the number of the record as its `id`.
 *
 * @example
 * ```ts
 * import { toFeature } from "@shapefile-ts/geojson";
 *
 * const [feature] = shapefile.records.slice(0, 1).map((record) => toFeature(record));
 * ```
 */
export function toFeature<A extends Attributes>(
  record: ShapefileRecord<A>,
  options: ToGeoJsonOptions = {},
): ShapefileFeature<A> {
  const { number, shape, attributes } = record;
  return {
    type: "Feature",
    id: number,
    geometry:
      shape === null
        ? null
        : geometryOf(shape, options, (reason, message) =>
            options.onReport?.({ reason, record: number, message: `Record ${number}: ${message}` }),
          ),
    properties: propertiesOf(attributes),
  };
}

/**
 * Converts a shapefile to GeoJSON, as RFC 7946 describes it: rings are closed, and
 * wind counterclockwise around a polygon and clockwise around its holes.
 *
 * GeoJSON has longitude and latitude in degrees. Positions are not converted here:
 * do that while reading, with `projectFrom`. It has no M values, so they are left
 * out. A `bigint` becomes text, and records marked as deleted are left out.
 *
 * @param shapefile - What `readShapefile` or `readShapefiles` gives.
 * @param options - How to sort the rings, and `onReport`.
 * @returns A feature for each record.
 *
 * @example
 * ```ts
 * import { toGeoJson } from "@shapefile-ts/geojson";
 * import { readShapefiles } from "@shapefile-ts/parser";
 *
 * const [roads] = await readShapefiles(files);
 * const text = roads && JSON.stringify(toGeoJson(roads));
 * ```
 */
export function toGeoJson<A extends Attributes>(
  shapefile: Shapefile<A>,
  options: ToGeoJsonOptions = {},
): ShapefileFeatures<A> {
  const [west, south, east, north] = shapefile.box ?? [0, 0, 0, 0];
  if (Math.max(-west, east) > 180 + TOLERANCE || Math.max(-south, north) > 90 + TOLERANCE) {
    options.onReport?.({
      reason: "notDegrees",
      message: "The positions are not in degrees. Convert them while reading, with projectFrom",
    });
  }
  return {
    type: "FeatureCollection",
    features: shapefile.records
      .filter(({ deleted }) => deleted !== true)
      .map((record) => toFeature(record, options)),
  };
}
