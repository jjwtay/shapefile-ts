import type { Position } from "geojson";

import type { Tell } from "./positions.js";

/** The area within a ring, positive when it is counterclockwise. */
export function areaOf(ring: readonly Position[]): number {
  const [x0 = 0, y0 = 0] = ring[0] ?? [];
  let twice = 0;
  for (let i = 1; i < ring.length; i += 1) {
    const [x1 = 0, y1 = 0] = ring[i - 1] ?? [];
    const [x2 = 0, y2 = 0] = ring[i] ?? [];
    // From the first position, so that large coordinates keep their digits.
    twice += (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  }
  return twice / 2;
}

function closed(ring: readonly Position[]): readonly Position[] {
  const [first] = ring;
  const last = ring.at(-1);
  return first === undefined || first.every((value, i) => value === last?.[i])
    ? ring
    : [...ring, first];
}

/**
 * The rings of a polygon, the outer one first, as RFC 7946 has them: closed, the
 * outer one counterclockwise and its holes clockwise. Nothing without an outer ring.
 */
export function polygonOf(rings: readonly (readonly Position[])[], tell: Tell): Position[][] {
  const polygon: Position[][] = [];
  for (const [i, ring] of rings.entries()) {
    const whole = closed(ring);
    if (whole.length < 4) {
      tell("tooShort", "a ring has fewer than four positions, and is left out");
      if (i === 0) {
        return [];
      }
    } else {
      const area = areaOf(whole);
      polygon.push((i === 0 ? area < 0 : area > 0) ? whole.toReversed() : [...whole]);
    }
  }
  return polygon;
}
