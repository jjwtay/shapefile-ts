import type { WktNode, WktValue } from "../wkt-types.js";
import { GEOGRAPHIC, type KnownGeographic, PROJECTED, ZONES } from "./known-crs.js";
import { formatWkt } from "./parse-wkt.js";

const DEGREE = 0.0174532925199433;
/** How much numbers can differ: programs write them with 15 or 17 digits. */
const TOLERANCE = 1e-10;

const node = (keyword: string, ...values: WktValue[]): WktNode => ({ keyword, values });

function geographic([, name, datum, ellipsoid, axis, flattening]: KnownGeographic): WktNode {
  return node(
    "GEOGCS",
    name,
    node("DATUM", datum, node("SPHEROID", ellipsoid, axis, flattening)),
    node("PRIMEM", "Greenwich", 0),
    node("UNIT", "Degree", DEGREE),
  );
}

function projected(
  name: string,
  base: number,
  projection: string,
  parameters: Readonly<Record<string, number>>,
): WktNode | undefined {
  const degrees = GEOGRAPHIC.find(([epsg]) => epsg === base);
  return (
    degrees &&
    node(
      "PROJCS",
      name,
      geographic(degrees),
      node("PROJECTION", projection),
      ...Object.entries(parameters).map(([key, value]) => node("PARAMETER", key, value)),
      node("UNIT", "Meter", 1),
    )
  );
}

function systemOf(epsg: number): WktNode | undefined {
  const degrees = GEOGRAPHIC.find(([code]) => code === epsg);
  if (degrees !== undefined) {
    return geographic(degrees);
  }
  const map = PROJECTED.find(([code]) => code === epsg);
  if (map !== undefined) {
    const [, base, name, projection, parameters] = map;
    return projected(name, base, projection, parameters);
  }
  const zones = ZONES.find(([zero, first, last]) => epsg >= zero + first && epsg <= zero + last);
  if (zones === undefined || !Number.isInteger(epsg)) {
    return undefined;
  }
  const [zero, , , base, prefix, suffix, northing] = zones;
  const zone = epsg - zero;
  return projected(`${prefix}${zone}${suffix}`, base, "Transverse_Mercator", {
    False_Easting: 500_000,
    False_Northing: northing,
    Central_Meridian: 6 * zone - 183,
    Scale_Factor: 0.9996,
    Latitude_Of_Origin: 0,
  });
}

/**
 * The WKT of a common coordinate system, as ArcGIS writes it into a `.prj`.
 *
 * @param epsg - The code of EPSG, such as `4326` for WGS 84 or `32632` for UTM zone
 * 32N. UTM and 35 others are known.
 * @returns The text, or `undefined` for a code that is not in the list.
 *
 * @example
 * ```ts
 * import { writeShapefile, wktOfEpsg } from "@shapefile-ts/parser";
 *
 * const { files } = writeShapefile({ prj: wktOfEpsg(2056) ?? "", records });
 * ```
 */
export function wktOfEpsg(epsg: number): string | undefined {
  const system = systemOf(epsg);
  return system && formatWkt(system);
}

/** The code that the name can stand for. */
function codeOfName(name: string): number | undefined {
  const lower = name.toLowerCase();
  const known =
    GEOGRAPHIC.find(([, own]) => own.toLowerCase() === lower)?.[0] ??
    PROJECTED.find(([, , own]) => own.toLowerCase() === lower)?.[0];
  if (known !== undefined) {
    return known;
  }
  const [, before = "", digits = "", after = ""] = /^(.*_)(\d{1,2})([a-z]?)$/.exec(lower) ?? [];
  const zone = Number(digits);
  const zones = ZONES.find(
    ([, first, last, , prefix, suffix]) =>
      prefix.toLowerCase() === before &&
      suffix.toLowerCase() === after &&
      zone >= first &&
      zone <= last,
  );
  return zones && zones[0] + zone;
}

const isParameter = (value: WktValue): value is WktNode =>
  typeof value === "object" && value.keyword.toUpperCase() === "PARAMETER";
const nameOf = ({ values: [name] }: WktNode): string => String(name).toLowerCase();

/** What makes the system: codes are left out, and parameters are in the order of their names. */
function essence({ values }: WktNode): WktValue[] {
  const own = values.filter(
    (value) => typeof value !== "object" || value.keyword.toUpperCase() !== "AUTHORITY",
  );
  return [
    ...own.filter((value) => !isParameter(value)),
    ...own.filter(isParameter).toSorted((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1)),
  ];
}

function isSame(a: WktValue | undefined, b: WktValue | undefined): boolean {
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= TOLERANCE * Math.max(Math.abs(a), Math.abs(b));
  }
  if (typeof a === "string" && typeof b === "string") {
    return a.toLowerCase() === b.toLowerCase();
  }
  if (typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  const [ofA, ofB] = [essence(a), essence(b)];
  return (
    a.keyword.toUpperCase() === b.keyword.toUpperCase() &&
    ofA.length === ofB.length &&
    ofA.every((value, i) => isSame(value, ofB[i]))
  );
}

/** The code of a system that is the same as one in the list, in all of its names and numbers. */
export function knownCode(system: WktNode): number | undefined {
  const [name] = system.values;
  const epsg = typeof name === "string" ? codeOfName(name) : undefined;
  return epsg !== undefined && isSame(system, systemOf(epsg)) ? epsg : undefined;
}
