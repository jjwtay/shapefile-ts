/** Compares shapes with the WKT that GDAL gives for them. */
import { polygonsOf, type Shape } from "../../src/index.js";

/** Positions, in lists as deep as those of the WKT. */
export type Nested = readonly (number | Nested)[];

/** The kind of a geometry, without "multi", and what is in it. */
export interface Geometry {
  readonly type: "point" | "line" | "polygon" | "surface";
  /** For each point, line or polygon of the geometry, its positions. */
  readonly members: Nested;
}

const KINDS = [
  [/^POINT/, "point", 1],
  [/^MULTIPOINT/, "point", 0],
  [/^LINESTRING/, "line", 1],
  [/^MULTILINESTRING/, "line", 0],
  [/^POLYGON/, "polygon", 1],
  [/^MULTIPOLYGON/, "polygon", 0],
] as const;

function nested(text: string): Nested {
  const json = text
    .replaceAll("(", "[")
    .replaceAll(")", "]")
    .replaceAll(/[^[\],]+/g, (position) => `[${position.trim().split(/\s+/).join(",")}]`);
  return JSON.parse(json) as Nested;
}

/** Reads WKT. The rings of all polygons in a collection become one surface. */
export function parseWkt(wkt: string): Geometry | null {
  if (wkt === "") {
    return null;
  }
  if (/^(?:GEOMETRYCOLLECTION|TIN)/.test(wkt)) {
    const rings = [...wkt.matchAll(/\([^()]+\)/g)].map(([ring]) => nested(ring));
    return { type: "surface", members: rings };
  }
  for (const [pattern, type, wrap] of KINDS) {
    if (pattern.test(wkt)) {
      const list = nested(wkt.slice(wkt.indexOf("(")));
      if (type === "point") {
        return { type, members: wrap === 1 ? list : list.flatMap((point) => point) };
      }
      return { type, members: wrap === 1 ? [list] : list };
    }
  }
  throw new Error(`Unexpected WKT: ${wkt.slice(0, 40)}`);
}

/** The triangles or the ring of a part of a multipatch. */
function facesOf(kind: string, positions: Nested): Nested {
  if (kind !== "triangleStrip" && kind !== "triangleFan") {
    return [positions];
  }
  return positions.slice(2).map((last, i) => {
    const first = positions[kind === "triangleFan" ? 0 : i] ?? 0;
    return [first, positions[i + 1] ?? 0, last, first];
  });
}

/** The geometry of a shape. */
export function geometryOf(shape: Shape | null | undefined): Geometry | null {
  if (shape === null || shape === undefined) {
    return null;
  }
  if (shape.type === "point") {
    const { x, y, z, m } = shape;
    return { type: "point", members: [[x, y, z, m].filter((value) => value !== undefined)] };
  }
  const { positions, z, m } = shape;
  const all = Array.from({ length: positions.length / 2 }, (_, i) =>
    [positions[2 * i], positions[2 * i + 1], z?.[i], m?.[i]].filter((value) => value !== undefined),
  );
  if (shape.type === "multipoint") {
    return { type: "point", members: all };
  }
  const parts = Array.from(shape.parts, (start, i) => all.slice(start, shape.parts[i + 1]));
  switch (shape.type) {
    case "polyline":
      return { type: "line", members: parts };
    case "polygon":
      return {
        type: "polygon",
        members: polygonsOf(shape).map((rings) => rings.map((ring) => parts[ring] ?? [])),
      };
    case "multipatch":
      return {
        type: "surface",
        members: parts.flatMap((part, i) => facesOf(shape.kinds[i] ?? "", part)),
      };
  }
}

/** The column `WKT` of a CSV file that GDAL wrote. */
export function wktOf(csv: string): string[] {
  return csv
    .trimEnd()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => /^"([^"]*)"/.exec(line)?.[1] ?? "");
}
