import type { Crs, CrsUnit, WktNode } from "../wkt-types.js";
import { knownCode } from "./known-systems.js";
import { parseWkt } from "./parse-wkt.js";

const GEOGRAPHIC = new Set(["GEOGCS", "GEOGCRS", "GEOGRAPHICCRS"]);
const PROJECTED = new Set(["PROJCS", "PROJCRS", "PROJECTEDCRS"]);
/** Those of the first version, and the names of the second in both of their lengths. */
const VERTICAL = new Set(["VERTCS", "VERT_CS", "VERTCRS", "VERTICALCRS"]);
/** Those that have others in them. */
const AROUND = new Set(["COMPD_CS", "COMPOUNDCRS", "BOUNDCRS", "SOURCECRS"]);
const UNITS = new Set(["UNIT", "LENGTHUNIT", "ANGLEUNIT"]);
const CODES = new Set(["AUTHORITY", "ID"]);
const DEGREE = Math.PI / 180;

const is = (names: ReadonlySet<string>, { keyword }: WktNode): boolean =>
  names.has(keyword.toUpperCase());

function childrenOf({ values }: WktNode): WktNode[] {
  return values.filter((value) => typeof value === "object");
}

function nameOf({ values: [name] }: WktNode): string {
  return typeof name === "string" ? name : "";
}

/** The systems in a list, also in one that is made of several. */
function systemsOf(nodes: readonly WktNode[]): WktNode[] {
  return nodes.flatMap((node) => (is(AROUND, node) ? systemsOf(childrenOf(node)) : [node]));
}

/** The unit of the positions. In the second version, each axis can have it. */
function unitOf(system: WktNode): CrsUnit | undefined {
  const children = childrenOf(system);
  const axes = children.filter(({ keyword }) => keyword.toUpperCase() === "AXIS");
  const unit = [...children, ...axes.flatMap(childrenOf)].find((node) => is(UNITS, node));
  const factor = unit?.values[1];
  return unit === undefined || typeof factor !== "number"
    ? undefined
    : { name: nameOf(unit), factor };
}

/** The code of EPSG that the text gives for this system, and not for a part of it. */
function statedCode(system: WktNode): number | undefined {
  for (const node of childrenOf(system)) {
    const [authority, code] = node.values;
    if (is(CODES, node) && String(authority).toUpperCase() === "EPSG") {
      const epsg = Number(code);
      return Number.isInteger(epsg) && epsg > 0 ? epsg : undefined;
    }
  }
  return undefined;
}

/**
 * Tells what the text of a `.prj` says about the positions.
 *
 * @param wkt - The text, such as the `prj` of a shapefile.
 * @returns The name, whether the positions are in degrees, the unit, and the code of
 * EPSG when there is no doubt about it.
 * @throws A {@link ShapefileError} when it is no WKT.
 *
 * @example
 * ```ts
 * import { readCrs } from "@shapefile-ts/parser";
 *
 * const crs = readCrs(roads.prj ?? "");
 * crs.name; // "WGS_1984_UTM_Zone_32N"
 * crs.isDegrees; // false
 * crs.epsg; // 32632
 * ```
 */
export function readCrs(wkt: string): Crs {
  const nodes = parseWkt(wkt);
  const systems = systemsOf(nodes);
  const system = systems.find((node) => is(GEOGRAPHIC, node) || is(PROJECTED, node)) ?? systems[0];
  const [first] = nodes;
  if (system === undefined || first === undefined) {
    return { name: first === undefined ? "" : nameOf(first), kind: "other", isDegrees: false };
  }
  const kind = is(GEOGRAPHIC, system)
    ? "geographic"
    : is(PROJECTED, system)
      ? "projected"
      : "other";
  const unit = unitOf(system);
  const epsg = statedCode(system) ?? knownCode(system);
  const heights = systems.find((node) => node !== system && is(VERTICAL, node));
  return {
    name: nameOf(system),
    kind,
    isDegrees:
      kind === "geographic" && unit !== undefined && Math.abs(unit.factor / DEGREE - 1) < 1e-9,
    ...(unit !== undefined && { unit }),
    ...(epsg !== undefined && { epsg }),
    ...(heights !== undefined && { vertical: nameOf(heights) }),
  };
}
