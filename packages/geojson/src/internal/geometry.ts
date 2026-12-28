import { type PolygonsOptions, polygonsOf, type Shape } from "@shapefile-ts/parser";
import type { Geometry, Position } from "geojson";

import { facesOf } from "./faces.js";
import { partsOf, positionOf, positionsOf, type Tell } from "./positions.js";
import { polygonOf } from "./rings.js";

function ofPolygons(polygons: readonly (readonly Position[][])[], tell: Tell): Geometry | null {
  const coordinates = polygons
    .map((rings) => polygonOf(rings, tell))
    .filter((rings) => rings.length > 0);
  const [first, ...others] = coordinates;
  if (first === undefined) {
    return null;
  }
  return others.length === 0
    ? { type: "Polygon", coordinates: first }
    : { type: "MultiPolygon", coordinates };
}

function ofLines(parts: readonly Position[][], tell: Tell): Geometry | null {
  const lines = parts.filter((line) => {
    if (line.length < 2) {
      tell("tooShort", "a line has fewer than two positions, and is left out");
    }
    return line.length >= 2;
  });
  const [first, ...others] = lines;
  if (first === undefined) {
    return null;
  }
  return others.length === 0
    ? { type: "LineString", coordinates: first }
    : { type: "MultiLineString", coordinates: lines };
}

/** The geometry of a shape, or `null` when nothing is left of it. */
export function geometryOf(shape: Shape, options: PolygonsOptions, tell: Tell): Geometry | null {
  switch (shape.type) {
    case "point": {
      const position = positionOf(shape.x, shape.y, shape.z, tell);
      return position === undefined ? null : { type: "Point", coordinates: position };
    }
    case "multipoint": {
      const coordinates = positionsOf(shape, 0, shape.positions.length / 2, tell);
      return coordinates.length === 0 ? null : { type: "MultiPoint", coordinates };
    }
    case "polyline":
      return ofLines(partsOf(shape, tell), tell);
    case "polygon": {
      const parts = partsOf(shape, tell);
      const polygons = polygonsOf(shape, options).map((rings) =>
        rings.map((ring) => parts[ring] ?? []),
      );
      return ofPolygons(polygons, tell);
    }
    case "multipatch":
      return ofPolygons(facesOf(shape, tell), tell);
  }
}
