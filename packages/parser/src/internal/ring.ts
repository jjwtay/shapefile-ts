import type { Box, PolygonShape } from "../types.js";

/** A ring of a polygon. */
export interface Ring {
  /** Which part of the shape it is. */
  readonly part: number;
  /** x and y of each position. */
  readonly positions: Float64Array;
  /** Twice its area, positive when it winds clockwise. */
  readonly area: number;
  readonly box: Box;
}

function ringOf(part: number, positions: Float64Array): Ring {
  const x0 = positions[0] ?? 0;
  const y0 = positions[1] ?? 0;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  let area = 0;
  let previousX = 0;
  let previousY = 0;
  for (let i = 0; i < positions.length; i += 2) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    west = Math.min(west, x);
    south = Math.min(south, y);
    east = Math.max(east, x);
    north = Math.max(north, y);
    // From the first position, since the area of a small ring far away would be lost.
    area += previousY * (x - x0) - previousX * (y - y0);
    previousX = x - x0;
    previousY = y - y0;
  }
  return { part, positions, area, box: [west, south, east, north] };
}

/** The rings of a polygon. */
export function ringsOf({ parts, positions }: PolygonShape): Ring[] {
  return Array.from(parts, (start, part) =>
    ringOf(part, positions.subarray(2 * start, 2 * (parts[part + 1] ?? positions.length / 2))),
  );
}

/** 1 when the position is in the ring, -1 when it is not, and 0 when it is on it. */
function sideOf({ positions }: Ring, x: number, y: number): -1 | 0 | 1 {
  let isInside = false;
  let ax = positions.at(-2) ?? 0;
  let ay = positions.at(-1) ?? 0;
  for (let i = 0; i < positions.length; i += 2) {
    const bx = positions[i] ?? 0;
    const by = positions[i + 1] ?? 0;
    if (ay > y !== by > y) {
      const cross = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
      if (cross === 0) {
        return 0;
      }
      if (cross > 0 === by > ay) {
        isInside = !isInside;
      }
    } else if (ay === y && by === y && Math.min(ax, bx) <= x && x <= Math.max(ax, bx)) {
      return 0;
    } else if (bx === x && by === y) {
      return 0;
    }
    ax = bx;
    ay = by;
  }
  return isInside ? 1 : -1;
}

/** How many more positions have to say the same before the others are not looked at. */
const CLEAR_LEAD = 3;

/**
 * Whether `inner` is in `outer`, when they do not cross. They may touch, so
 * the positions vote: one that is on the other ring, or next to it by a
 * rounding error, does not decide alone.
 */
export function contains(outer: Ring, inner: Ring): boolean {
  const [west, south, east, north] = outer.box;
  const [w, s, e, n] = inner.box;
  if (w < west || s < south || e > east || n > north) {
    return false;
  }
  let lead = 0;
  for (let i = 0; i < inner.positions.length && Math.abs(lead) < CLEAR_LEAD; i += 2) {
    lead += sideOf(outer, inner.positions[i] ?? 0, inner.positions[i + 1] ?? 0);
  }
  return lead >= 0;
}
