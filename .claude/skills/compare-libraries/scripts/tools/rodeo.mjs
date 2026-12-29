import { readFileSync } from "node:fs";

import { setsOfZip } from "./shared.mjs";

const position = ({ x, y, z }) => (z === undefined ? [x, y] : [x, y, z]);

const point = ([x, y, z]) => (z === undefined ? { x, y } : { x, y, z });

/** It leaves out the position that closes a ring. */
const ring = (points) => [...points, points[0]].map(position);
const geometryOf = (shape) => {
  switch (shape?.kind) {
    case "point":
      return { type: "MultiPoint", coordinates: shape.points.map(position) };
    case "line":
      return {
        type: "MultiLineString",
        coordinates: shape.parts.map((part) => part.map(position)),
      };
    case "polygon":
      return {
        type: "MultiPolygon",
        coordinates: shape.polygons.map(({ outer, holes }) => [outer, ...holes].map(ring)),
      };
    default:
      return null;
  }
};
const featuresOf = ({ features, fields, rows, patches = [] }) => {
  const faces = new Map(patches.map((patch) => [patch.feature, patch.faces]));
  return features.map((shape, i) => ({
    type: "Feature",
    properties: Object.fromEntries(fields.map(({ name }, j) => [name, rows[i]?.[j]])),
    geometry: faces.has(i)
      ? {
          type: "MultiPolygon",
          coordinates: faces
            .get(i)
            .map((f) => [[f.slice(0, 3), f.slice(3, 6), f.slice(6, 9), f.slice(0, 3)]]),
        }
      : geometryOf(shape),
  }));
};

const open = (points) => points.slice(0, -1).map(point);
const polygon = ([outer, ...holes]) => ({ outer: open(outer), holes: holes.map(open) });
const shapeOf = ({ type, coordinates }) =>
  ({
    Point: () => ({ kind: "point", points: [point(coordinates)] }),
    MultiPoint: () => ({ kind: "point", points: coordinates.map(point) }),
    LineString: () => ({ kind: "line", parts: [coordinates.map(point)] }),
    MultiLineString: () => ({ kind: "line", parts: coordinates.map((part) => part.map(point)) }),
    Polygon: () => ({ kind: "polygon", polygons: [polygon(coordinates)] }),
    MultiPolygon: () => ({ kind: "polygon", polygons: coordinates.map(polygon) }),
  })[type]();

export async function loadRodeo() {
  const rodeo = await import("@rodeo.build/shapefile");
  // Its README hands over the module of WebAssembly, which is faster.
  await rodeo.wasm.use(readFileSync("node_modules/@rodeo.build/shapefile/shapefile.wasm"));

  const read = (files) =>
    rodeo.readShapefiles(
      new Map(
        Object.entries(files)
          .filter(([, bytes]) => bytes !== undefined)
          .map(([extension, bytes]) => [`a.${extension}`, bytes]),
      ),
    )[0];

  return {
    features: (files) => featuresOf(read(files)),
    table({ dbf, cpg, dbt, fpt }) {
      const memo = dbt ? { bytes: dbt, kind: "dbt" } : fpt ? { bytes: fpt, kind: "fpt" } : null;
      const text = cpg === undefined ? null : new TextDecoder().decode(cpg);
      const { fields, rows } = rodeo.parseDbf(dbf, text, memo);
      return rows.map((row) => Object.fromEntries(fields.map(({ name }, i) => [name, row[i]])));
    },
    archive: async (bytes) =>
      (await rodeo.shp.read(bytes, { name: "a.zip" })).map((set) => ({
        name: set.name,
        features: featuresOf(set),
      })),
    tells(files) {
      const { notes = [], skipped } = read(files);
      return notes.length > 0 || skipped > 0;
    },
    write({ features }) {
      const shapesOf = features.map(({ geometry }) => geometry && shapeOf(geometry));
      const kinds = new Set(shapesOf.flatMap((shape) => shape?.kind ?? []));
      return [...kinds].flatMap((kind, i) => {
        // As in our package, features without a geometry go with the first kind.
        const isOwn = (shape) => (shape === null ? i === 0 : shape.kind === kind);
        const { fields, rows } = rodeo.fieldsOf(
          features
            .filter((_, j) => isOwn(shapesOf[j]))
            .map(({ properties }) => ({ props: properties })),
        );
        const set = { name: "a", features: shapesOf.filter(isOwn), fields, rows, crs: rodeo.WGS84 };
        return setsOfZip(rodeo.shp.write(set));
      });
    },
  };
}
