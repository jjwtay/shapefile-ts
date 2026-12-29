import type { Shape, Shapefile } from "@shapefile-ts/parser";
import type { FeatureCollection, Geometry } from "geojson";
import { describe, expect, expectTypeOf, it } from "vitest";

import { type GeoJsonReport, toFeature, toGeoJson, type ToGeoJsonOptions } from "../src/index.js";

const BOX = [0, 0, 0, 0] as const;

/** Positions of a shape from lists of x and y. */
const positions = (...parts: readonly (readonly number[])[]) => {
  let at = 0;
  const starts = parts.map((part) => {
    const start = at;
    at += part.length / 2;
    return start;
  });
  return {
    box: BOX,
    positions: Float64Array.from(parts.flat()),
    parts: Uint32Array.from(starts),
  };
};

/** The geometry of a shape, and what was reported. */
function convert(shape: Shape | null, options: ToGeoJsonOptions = {}) {
  const reports: GeoJsonReport[] = [];
  const { geometry } = toFeature(
    { number: 7, shape, attributes: {} },
    { ...options, onReport: (report) => reports.push(report) },
  );
  return { geometry, reasons: reports.map(({ reason, record }) => [reason, record]) };
}

// Clockwise, as in a shapefile, and the same the other way round.
const OUTER = [0, 0, 0, 9, 9, 9, 9, 0, 0, 0];
const HOLE = [1, 1, 2, 1, 2, 2, 1, 1];
const RING = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
  [0, 0],
];

describe("the properties", () => {
  it("are a copy in the same order, with a bigint as text", () => {
    const attributes = { B: "x", A: 1.5, NONE: null, OPEN: false, ID: 9007199254740993n };
    const { properties } = toFeature({ number: 1, shape: null, attributes });
    expect(Object.entries(properties)).toEqual([
      ["B", "x"],
      ["A", 1.5],
      ["NONE", null],
      ["OPEN", false],
      ["ID", "9007199254740993"],
    ]);
    expect(properties).not.toBe(attributes);
    expect(attributes.ID).toBe(9007199254740993n);
  });

  it("can have a name that objects have", () => {
    const attributes = Object.fromEntries([
      ["__proto__", "x"],
      ["constructor", 2n],
    ]);
    const { properties } = toFeature({ number: 1, shape: null, attributes });
    expect(Object.entries(properties)).toEqual([
      ["__proto__", "x"],
      ["constructor", "2"],
    ]);
    expect(Object.getPrototypeOf(properties)).toBe(Object.prototype);
    expect(JSON.stringify(properties)).toBe('{"__proto__":"x","constructor":"2"}');
  });
});

describe("the geometry", () => {
  it("of a point has Z, and not M", () => {
    expect(convert({ type: "point", x: 1, y: 2 })).toEqual({
      geometry: { type: "Point", coordinates: [1, 2] },
      reasons: [],
    });
    expect(convert({ type: "point", x: 1, y: 2, z: 3, m: 4 }).geometry).toEqual({
      type: "Point",
      coordinates: [1, 2, 3],
    });
  });

  it("of nothing is null", () => {
    expect(convert(null)).toEqual({ geometry: null, reasons: [] });
  });

  it("of a multipoint", () => {
    const shape = {
      type: "multipoint",
      box: BOX,
      positions: Float64Array.of(1, 2, 3, 4),
      z: Float64Array.of(5, 6),
    } as const;
    expect(convert(shape).geometry).toEqual({
      type: "MultiPoint",
      coordinates: [
        [1, 2, 5],
        [3, 4, 6],
      ],
    });
  });

  it("of one line, and of several", () => {
    const line = [
      [0, 0],
      [1, 1],
    ];
    expect(convert({ type: "polyline", ...positions([0, 0, 1, 1]) }).geometry).toEqual({
      type: "LineString",
      coordinates: line,
    });
    expect(
      convert({ type: "polyline", ...positions([0, 0, 1, 1], [0, 0, 1, 1]) }).geometry,
    ).toEqual({ type: "MultiLineString", coordinates: [line, line] });
  });

  it("of a polygon has its rings wound as RFC 7946 says", () => {
    expect(convert({ type: "polygon", ...positions(OUTER, HOLE) }).geometry).toEqual({
      type: "Polygon",
      coordinates: [
        RING,
        [
          [1, 1],
          [2, 2],
          [2, 1],
          [1, 1],
        ],
      ],
    });
  });

  it("of several polygons", () => {
    const far = OUTER.map((value) => value + 20);
    expect(convert({ type: "polygon", ...positions(OUTER, far) }).geometry).toMatchObject({
      type: "MultiPolygon",
      coordinates: [[RING], [RING.map((position) => position.map((value) => value + 20))]],
    });
  });

  it("can go by which ring is in which", () => {
    const wrong = [1, 1, 2, 2, 2, 1, 1, 1];
    const shape = { type: "polygon", ...positions(OUTER, wrong) } as const;
    expect(convert(shape).geometry?.type).toBe("MultiPolygon");
    expect(convert(shape, { winding: "ignore" }).geometry?.type).toBe("Polygon");
  });

  it("has closed rings", () => {
    expect(convert({ type: "polygon", ...positions(OUTER.slice(0, 8)) }).geometry).toEqual({
      type: "Polygon",
      coordinates: [RING],
    });
  });

  it("of a multipatch has a polygon for each triangle, and for each ring with its holes", () => {
    const strip = [0, 0, 1, 0, 0, 1, 1, 1];
    const parts = positions(strip, strip, OUTER, HOLE, OUTER, HOLE, OUTER);
    const { geometry } = convert({
      type: "multipatch",
      ...parts,
      z: new Float64Array(parts.positions.length / 2).fill(5),
      kinds: [
        "triangleStrip",
        "triangleFan",
        "outerRing",
        "innerRing",
        "firstRing",
        "ring",
        "outerRing",
      ],
    });
    expect(geometry?.type).toBe("MultiPolygon");
    const polygons = geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
    expect(polygons.map((rings) => rings.map((ring) => ring.length))).toEqual([
      [4],
      [4],
      [4],
      [4],
      [5, 4],
      [5, 4],
      [5],
    ]);
    expect(polygons[0]?.[0]).toEqual([
      [0, 0, 5],
      [1, 0, 5],
      [0, 1, 5],
      [0, 0, 5],
    ]);
  });
});

describe("what GeoJSON cannot have", () => {
  it("is left out, with a report: positions that are not numbers", () => {
    expect(convert({ type: "polyline", ...positions([0, 0, NaN, 1, 1, 1]) })).toEqual({
      geometry: {
        type: "LineString",
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      },
      reasons: [["notANumber", 7]],
    });
    expect(convert({ type: "point", x: 1, y: 2, z: NaN }).geometry).toEqual({
      type: "Point",
      coordinates: [1, 2],
    });
  });

  it("is left out, with a report: lines of one position, and rings of two", () => {
    expect(convert({ type: "polyline", ...positions([0, 0]) })).toEqual({
      geometry: null,
      reasons: [["tooShort", 7]],
    });
    expect(convert({ type: "polygon", ...positions(OUTER, [1, 1, 2, 2, 1, 1]) })).toEqual({
      geometry: { type: "Polygon", coordinates: [RING] },
      reasons: [["tooShort", 7]],
    });
  });
});

type Road = { readonly NAME: string; readonly ID: bigint };
const shapefile = (x: number): Shapefile<Road> => ({
  type: "point",
  box: [x, 1, x, 1],
  fields: [],
  records: [
    { number: 1, shape: { type: "point", x, y: 1 }, attributes: { NAME: "a", ID: 12n } },
    { number: 2, deleted: true, shape: null, attributes: { NAME: "b", ID: 13n } },
  ],
});

describe("toGeoJson", () => {
  it("gives a feature for each record, with its number as the id", () => {
    const collection = toGeoJson(shapefile(1));
    expect(collection).toEqual({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: 1,
          geometry: { type: "Point", coordinates: [1, 1] },
          properties: { NAME: "a", ID: "12" },
        },
      ],
    });
    expect(JSON.parse(JSON.stringify(collection))).toEqual(collection);
  });

  it("reports positions that are not in degrees", () => {
    const reports: GeoJsonReport[] = [];
    const options = { onReport: (report: GeoJsonReport) => reports.push(report) };
    toGeoJson(shapefile(180.0000005), options);
    expect(reports).toEqual([]);
    toGeoJson(shapefile(500_000), options);
    expect(reports).toMatchObject([{ reason: "notDegrees" }]);
  });

  it("keeps the types of the attributes", () => {
    const collection = toGeoJson(shapefile(1));
    expectTypeOf(collection).toExtend<FeatureCollection<Geometry | null>>();
    expectTypeOf(collection.features[0]?.properties.NAME).toEqualTypeOf<string | undefined>();
    expectTypeOf(collection.features[0]?.properties.ID).toEqualTypeOf<string | undefined>();
  });
});
