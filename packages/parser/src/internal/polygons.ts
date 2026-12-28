import type { PolygonShape, PolygonsOptions } from "../types.js";
import { contains, type Ring, ringsOf } from "./ring.js";

/** Rings, the smallest first. */
function bySize(rings: readonly Ring[]): Ring[] {
  return rings.toSorted((a, b) => Math.abs(a.area) - Math.abs(b.area));
}

/** The polygons with these outer rings, in the order of the file. Each hole goes into the smallest around it. */
function assemble(outers: readonly Ring[], holes: readonly Ring[]) {
  const polygons = new Map(outers.map(({ part }) => [part, [part]]));
  const candidates = bySize(outers);
  const orphans: Ring[] = [];
  for (const hole of holes) {
    const around = candidates.find((outer) => contains(outer, hole));
    if (around === undefined) {
      orphans.push(hole);
    } else {
      polygons.get(around.part)?.push(hole.part);
    }
  }
  return { polygons: [...polygons.values()], orphans };
}

function byWinding(rings: readonly Ring[]): number[][] {
  // A ring without an area can only be a hole, or it is in no ring.
  const clockwise = rings.filter(({ area }) => area > 0);
  const others = rings.filter(({ area }) => area <= 0);
  const { polygons, orphans } = assemble(clockwise, others);
  if (orphans.length === 0) {
    return polygons;
  }
  const reversed = assemble(others, clockwise);
  if (reversed.orphans.length === 0) {
    return reversed.polygons;
  }
  return [...polygons, ...orphans.map(({ part }) => [part])].toSorted(([a = 0], [b = 0]) => a - b);
}

/** A ring in no other, or in a hole, is the outside of a polygon. */
function byNesting(rings: readonly Ring[]): number[][] {
  const isHole = new Map<Ring, boolean>();
  const larger: Ring[] = [];
  for (const ring of bySize(rings).toReversed()) {
    const around = larger.findLast((other) => contains(other, ring));
    isHole.set(ring, around !== undefined && isHole.get(around) !== true);
    larger.push(ring);
  }
  return assemble(
    rings.filter((ring) => isHole.get(ring) !== true),
    rings.filter((ring) => isHole.get(ring) === true),
  ).polygons;
}

/**
 * Tells which rings of a polygon belong together. A record can have several
 * polygons, and the file does not say which hole is in which.
 *
 * @param shape - The shape of a record.
 * @param options - Whether to go by the winding of the rings.
 * @returns For each polygon the indexes of its parts: first the ring around it,
 * then its holes.
 *
 * @example
 * ```ts
 * import { polygonsOf } from "@shapefile-ts/parser";
 *
 * for (const [outer, ...holes] of polygonsOf(shape)) {
 *   // shape.parts[outer] is the index of the first position of the outer ring
 * }
 * ```
 */
export function polygonsOf(
  shape: PolygonShape,
  { winding = "trust" }: PolygonsOptions = {},
): readonly (readonly number[])[] {
  if (shape.parts.length === 1) {
    return [[0]];
  }
  const rings = ringsOf(shape);
  return winding === "trust" ? byWinding(rings) : byNesting(rings);
}
