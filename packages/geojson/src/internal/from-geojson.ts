import type {
  AttributesInput,
  AttributeValue,
  RecordInput,
  ShapeInput,
  ShapeType,
} from "@shapefile-ts/parser";
import type { Feature, GeoJsonProperties, Geometry } from "geojson";

import type { FromGeoJsonOptions, GeoJsonInput, GeoJsonShapefile } from "../from-types.js";
import { shapeOfGeometry, singlesOf, type TellFrom } from "./shapes.js";

/** WGS 84 as ArcGIS writes it, which all programs read. */
const WGS_84 =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
/** The names that files from before RFC 7946 have for it. */
const IS_WGS_84 = /(?:CRS:?84|EPSG:.*\b4326)$/i;

type InputFeature = Feature<Geometry | null, GeoJsonProperties>;

function featuresOf(geojson: GeoJsonInput): readonly InputFeature[] {
  switch (geojson.type) {
    case "FeatureCollection":
      return geojson.features;
    case "Feature":
      return [geojson];
    default:
      return [{ type: "Feature", geometry: geojson, properties: {} }];
  }
}

/** The name of the coordinate system that a file from before RFC 7946 can have. */
function crsOf(geojson: object): string | undefined {
  const { crs } = geojson as {
    readonly crs?: { readonly properties?: { readonly name?: unknown } };
  };
  const name = crs?.properties?.name;
  return typeof name === "string" ? name : undefined;
}

function valueOf(name: string, value: unknown, tell: TellFrom): AttributeValue | undefined {
  switch (typeof value) {
    case "string":
    case "number":
    case "bigint":
    case "boolean":
    case "undefined":
      return value;
    default:
      if (value === null) {
        return null;
      }
      tell("nestedValue", `its property ${name} is a list or an object, and is written as JSON`);
      return JSON.stringify(value);
  }
}

function attributesOf(
  { id, properties }: InputFeature,
  { idField }: FromGeoJsonOptions,
  tell: TellFrom,
): AttributesInput {
  const own = Object.entries(properties ?? {}).map(
    ([name, value]) => [name, valueOf(name, value, tell)] as const,
  );
  return Object.fromEntries(idField === undefined ? own : [[idField, id ?? null], ...own]);
}

/** A record, and the place of its feature. */
interface Converted {
  readonly feature: InputFeature;
  readonly shape: ShapeInput | null;
  readonly attributes: AttributesInput;
}

function convert(feature: InputFeature, options: FromGeoJsonOptions, tell: TellFrom): Converted[] {
  const attributes = attributesOf(feature, options, tell);
  const { geometry } = feature;
  if (geometry === null) {
    return [{ feature, shape: null, attributes }];
  }
  if (geometry.type === "GeometryCollection") {
    tell("splitCollection", "its geometry is a collection. Each member becomes a record");
  }
  const shapes = singlesOf(geometry).map((single) => shapeOfGeometry(single, tell));
  return (shapes.length === 0 ? [null] : shapes).map((shape) => ({ feature, shape, attributes }));
}

/**
 * Converts GeoJSON to shapefiles, which `writeShapefile` or `writeShapefiles` writes.
 *
 * A shapefile has one kind of shapes. When there are several, each gets its own
 * shapefile, and features without a geometry are in the first. Rings are wound as a
 * shapefile has them, whichever way they wind here.
 *
 * @param geojson - A `FeatureCollection`, a feature or a geometry.
 * @param options - The path, the coordinate system, and what happens to the `id`.
 * @returns A shapefile for each kind, in the order in which they first come. There is
 * always at least one.
 *
 * @example
 * ```ts
 * import { fromGeoJson } from "@shapefile-ts/geojson";
 * import { writeShapefiles } from "@shapefile-ts/parser";
 * import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
 *
 * const shapefiles = fromGeoJson(geojson, { path: "cities" });
 * const bytes = await writeShapefiles(shapefiles, { zip: fflateAdapter });
 * ```
 */
export function fromGeoJson(
  geojson: GeoJsonInput,
  options: FromGeoJsonOptions = {},
): GeoJsonShapefile[] {
  const { path = "features", prj, onReport } = options;
  const crs = crsOf(geojson);
  if (prj === undefined && crs !== undefined && !IS_WGS_84.test(crs)) {
    const message = `The positions are in ${crs}. Give its WKT with prj, else the file says WGS 84`;
    onReport?.({ reason: "otherCrs", message });
  }
  const converted = featuresOf(geojson).flatMap((feature, i) =>
    convert(feature, options, (reason, message) =>
      onReport?.({ reason, feature: i, message: `Feature ${i}: ${message}` }),
    ),
  );

  const kinds = new Set<ShapeType>();
  for (const { shape } of converted) {
    if (shape !== null) {
      kinds.add(shape.type);
    }
  }
  const [first = null] = kinds;
  const groups = new Map<ShapeType | null, Converted[]>([[first, []]]);
  for (const record of converted) {
    const type = record.shape?.type ?? first;
    const group = groups.get(type) ?? [];
    groups.set(type, group);
    group.push(record);
  }
  if (groups.size > 1) {
    const message = `There are several kinds of geometries: ${[...kinds].join(", ")}. Each gets its own shapefile`;
    onReport?.({ reason: "severalKinds", message });
  }
  const isLost = ({ feature: { id } }: Converted, i: number): boolean =>
    id !== undefined && id !== i + 1;
  if (options.idField === undefined && [...groups.values()].some((group) => group.some(isLost))) {
    const message = "The id of the features is left out. Put it into a field with idField";
    onReport?.({ reason: "leftOutId", message });
  }
  return Array.from(groups, ([type, group]) => ({
    path: groups.size > 1 ? `${path}_${type}` : path,
    type,
    prj: prj ?? WGS_84,
    records: group.map(({ shape, attributes }): RecordInput => ({ shape, attributes })),
  }));
}
