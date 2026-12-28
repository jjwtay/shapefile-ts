import type { PolygonsOptions } from "../types.js";
import { polygonsOf } from "./polygons.js";
import type { Lists } from "./prepare-shape.js";
import { ringsOf } from "./ring.js";

const NO_BOX = [0, 0, 0, 0] as const;

/** For each position of the result, the index of that in the shape. */
function closedOrder({ parts = new Uint32Array(0), positions }: Lists) {
  const count = positions.length / 2;
  const starts: number[] = [];
  const order: number[] = [];
  for (const [i, start] of parts.entries()) {
    const last = (parts[i + 1] ?? count) - 1;
    starts.push(order.length);
    for (let at = start; at <= last; at += 1) {
      order.push(at);
    }
    if (
      positions[2 * start] !== positions[2 * last] ||
      positions[2 * start + 1] !== positions[2 * last + 1]
    ) {
      order.push(start);
    }
  }
  return { starts, order };
}

const pick = (values: Float64Array | undefined, order: readonly number[]) =>
  values && Float64Array.from(order, (at) => values[at] ?? Number.NaN);

function reordered(lists: Lists, starts: readonly number[], order: readonly number[]): Lists {
  const positions = new Float64Array(2 * order.length);
  for (const [i, at] of order.entries()) {
    positions[2 * i] = lists.positions[2 * at] ?? 0;
    positions[2 * i + 1] = lists.positions[2 * at + 1] ?? 0;
  }
  return {
    ...lists,
    positions,
    z: pick(lists.z, order),
    m: pick(lists.m, order),
    parts: Uint32Array.from(starts),
  };
}

/**
 * Closes the rings of a polygon, and winds them as the specification says:
 * clockwise around a polygon, and the other way round its holes.
 */
export function closedAndWound(lists: Lists, options: PolygonsOptions): Lists {
  const { starts, order } = closedOrder(lists);
  const isClosed = order.length === lists.positions.length / 2;
  const closed = isClosed ? lists : reordered(lists, starts, order);
  const { positions, parts = new Uint32Array(0) } = closed;
  const shape = { type: "polygon", box: NO_BOX, positions, parts } as const;
  const outer = new Set(polygonsOf(shape, options).map(([first]) => first));
  const wrong = ringsOf(shape).filter(({ part, area }) => (outer.has(part) ? area < 0 : area > 0));
  if (wrong.length === 0) {
    return closed;
  }
  const count = positions.length / 2;
  const turned = Array.from({ length: count }, (_, i) => i);
  for (const { part } of wrong) {
    const start = parts[part] ?? 0;
    const end = parts[part + 1] ?? count;
    for (let i = start; i < end; i += 1) {
      turned[i] = start + end - 1 - i;
    }
  }
  return reordered(closed, [...parts], turned);
}
