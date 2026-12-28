import type { ShapeInput } from "@shapefile-ts/parser";
import type { Geometry, GeometryCollection, Position } from "geojson";

import type { FromGeoJsonReportReason } from "../from-types.js";
import { areaOf } from "./rings.js";

/** Tells about a feature. */
export type TellFrom = (reason: FromGeoJsonReportReason, message: string) => void;

/** A geometry that is not a collection. */
export type SingleGeometry = Exclude<Geometry, GeometryCollection>;

/** The geometries of a collection, also those in collections within it. */
export function singlesOf(geometry: Geometry): SingleGeometry[] {
  return geometry.type === "GeometryCollection"
    ? geometry.geometries.flatMap(singlesOf)
    : [geometry];
}

/** The Z of positions, or nothing when none has one. */
function heightsOf(positions: readonly Position[], tell: TellFrom): Float64Array | undefined {
  const count = positions.filter((position) => position.length > 2).length;
  if (count === 0) {
    return undefined;
  }
  if (count < positions.length) {
    tell("missingZ", "some of its positions have no Z, and get 0");
  }
  return Float64Array.from(positions, ([, , z = 0]) => z);
}

/** The lists of a shape from the positions of its parts. */
function listsOf(parts: readonly (readonly Position[])[], tell: TellFrom) {
  const all = parts.flat();
  const positions = new Float64Array(2 * all.length);
  for (const [i, [x = Number.NaN, y = Number.NaN]] of all.entries()) {
    positions[2 * i] = x;
    positions[2 * i + 1] = y;
  }
  const starts = new Uint32Array(parts.length);
  let at = 0;
  for (const [i, part] of parts.entries()) {
    starts[i] = at;
    at += part.length;
  }
  const z = heightsOf(all, tell);
  return { positions, parts: starts, ...(z !== undefined && { z }) };
}

/** The rings of polygons, clockwise around each and the other way round its holes. */
function woundRings(polygons: readonly (readonly (readonly Position[])[])[]) {
  return polygons.flatMap((rings) =>
    rings.map((ring, i) => {
      const area = areaOf(ring);
      return (i === 0 ? area > 0 : area < 0) ? ring.toReversed() : ring;
    }),
  );
}

function shapeOf(geometry: SingleGeometry, tell: TellFrom): ShapeInput {
  switch (geometry.type) {
    case "Point": {
      const [x = Number.NaN, y = Number.NaN, z] = geometry.coordinates;
      return { type: "point", x, y, ...(z !== undefined && { z }) };
    }
    case "MultiPoint": {
      const { parts: _parts, ...lists } = listsOf([geometry.coordinates], tell);
      return { type: "multipoint", ...lists };
    }
    case "LineString":
      return { type: "polyline", ...listsOf([geometry.coordinates], tell) };
    case "MultiLineString":
      return { type: "polyline", ...listsOf(geometry.coordinates, tell) };
    case "Polygon":
      return { type: "polygon", ...listsOf(woundRings([geometry.coordinates]), tell) };
    case "MultiPolygon":
      return { type: "polygon", ...listsOf(woundRings(geometry.coordinates), tell) };
  }
}

/** The shape of a geometry, or `null` when it is empty. */
export function shapeOfGeometry(geometry: SingleGeometry, tell: TellFrom): ShapeInput | null {
  const shape = geometry.coordinates.length === 0 ? null : shapeOf(geometry, tell);
  if (shape === null || (shape.type !== "point" && shape.positions.length === 0)) {
    tell("noPositions", "its geometry is empty, and becomes a null shape");
    return null;
  }
  return shape;
}
