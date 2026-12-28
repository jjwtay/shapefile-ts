import type { PointShape, Shape } from "@shapefile-ts/parser";
import type { Position } from "geojson";

import type { GeoJsonReportReason } from "../types.js";

/** Tells about what is left out of a record. */
export type Tell = (reason: GeoJsonReportReason, message: string) => void;

/** A shape that has a list of positions. */
export type ListShape = Exclude<Shape, PointShape>;

/** A position with Z when it has one, or nothing when it is not a number. */
export function positionOf(
  x: number,
  y: number,
  z: number | undefined,
  tell: Tell,
): Position | undefined {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    tell("notANumber", "a position is not a number, and is left out");
    return undefined;
  }
  if (z !== undefined && !Number.isFinite(z)) {
    tell("notANumber", "the Z of a position is not a number, and is left out");
    return [x, y];
  }
  return z === undefined ? [x, y] : [x, y, z];
}

/** The positions of a shape from one index to another. */
export function positionsOf(shape: ListShape, start: number, end: number, tell: Tell): Position[] {
  const list: Position[] = [];
  for (let i = start; i < end; i += 1) {
    const position = positionOf(
      shape.positions[2 * i] ?? NaN,
      shape.positions[2 * i + 1] ?? NaN,
      shape.z?.[i],
      tell,
    );
    if (position !== undefined) {
      list.push(position);
    }
  }
  return list;
}

/** The positions of each part of a shape. */
export function partsOf(shape: ListShape & { readonly parts: Uint32Array }, tell: Tell) {
  const { parts, positions } = shape;
  return Array.from(parts, (start, i) =>
    positionsOf(shape, start, parts[i + 1] ?? positions.length / 2, tell),
  );
}
