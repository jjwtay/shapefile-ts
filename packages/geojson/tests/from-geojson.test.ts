import { readShapefile, writeShapefile } from "@shapefile-ts/parser";
import type { Feature, Geometry } from "geojson";
import { describe, expect, it } from "vitest";

import {
  fromGeoJson,
  type FromGeoJsonOptions,
  type FromGeoJsonReport,
  type GeoJsonInput,
  toGeoJson,
} from "../src/index.js";

/** Converts, writes and reads again, and keeps the reasons of the reports. */
function convert(geojson: GeoJsonInput, options: FromGeoJsonOptions = {}) {
  const reasons: (string | number | undefined)[][] = [];
  const onReport = ({ reason, feature }: FromGeoJsonReport) => reasons.push([reason, feature]);
  const inputs = fromGeoJson(geojson, { ...options, onReport });
  const files = inputs.map((input) => ({
    path: input.path,
    ...readShapefile(writeShapefile(input).files),
  }));
  return { files, reasons };
}

const feature = (geometry: Geometry | null, properties: Feature["properties"] = {}) =>
  ({ type: "Feature", geometry, properties }) as const;
const collection = (...features: Feature<Geometry | null>[]) =>
  ({ type: "FeatureCollection", features }) as const;

const POINT = { type: "Point", coordinates: [1, 2] } as const satisfies Geometry;
const LINE: Geometry = {
  type: "LineString",
  coordinates: [
    [0, 0],
    [1, 1],
  ],
};
// Counterclockwise around it and clockwise in the hole, as RFC 7946 has them.
const OUTER = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
  [0, 0],
];
const HOLE = [
  [1, 1],
  [1, 2],
  [2, 2],
  [1, 1],
];

describe("each geometry becomes a shape, and the same geometry again", () => {
  it.each<[string, Geometry]>([
    ["point", POINT],
    ["point", { type: "Point", coordinates: [1, 2, 3] }],
    ["multipoint", { type: "MultiPoint", coordinates: [[1, 2]] }],
    ["polyline", LINE],
    ["polyline", { type: "MultiLineString", coordinates: [OUTER, HOLE] }],
    ["polygon", { type: "Polygon", coordinates: [OUTER, HOLE] }],
    [
      "polygon",
      {
        type: "MultiPolygon",
        coordinates: [[OUTER, HOLE], [HOLE.map(([x = 0, y = 0]) => [x + 20, y]).toReversed()]],
      },
    ],
  ])("%s", (type, geometry) => {
    const { files, reasons } = convert(collection(feature(geometry, { A: 1 })));
    expect(files).toMatchObject([{ path: "features", type }]);
    expect(files.map((file) => toGeoJson(file).features[0]?.geometry)).toEqual([geometry]);
    expect(reasons).toEqual([]);
  });

  it("with rings that wind in any way", () => {
    const wrong: Geometry = {
      type: "Polygon",
      coordinates: [OUTER.toReversed(), HOLE.toReversed()],
    };
    const mixed: Geometry = { type: "Polygon", coordinates: [OUTER, HOLE.toReversed()] };
    for (const geometry of [wrong, mixed]) {
      const [file] = convert(geometry).files;
      expect(file && toGeoJson(file).features[0]?.geometry).toEqual({
        type: "Polygon",
        coordinates: [OUTER, HOLE],
      });
    }
  });
});

describe("the input", () => {
  it("can be a feature or a geometry", () => {
    expect(convert(feature(POINT, { A: 1 })).files).toMatchObject([
      { records: [{ shape: { x: 1 }, attributes: { A: 1 } }] },
    ]);
    expect(convert(POINT).files).toMatchObject([{ records: [{ shape: { x: 1 } }] }]);
  });

  it("can be empty, or have no geometries", () => {
    expect(convert(collection()).files).toMatchObject([{ records: [] }]);
    const { files } = convert(collection(feature(null, { A: 1 })));
    expect(files).toMatchObject([{ records: [{ shape: null, attributes: { A: 1 } }] }]);
  });

  it("with several kinds of geometries becomes a shapefile for each", () => {
    const { files, reasons } = convert(
      collection(
        feature(LINE, { A: 1 }),
        feature(POINT, { A: 2 }),
        feature(null, { A: 3 }),
        feature(LINE, { A: 4 }),
      ),
      { path: "data/map" },
    );
    expect(files.map(({ path, records }) => [path, records.map((r) => r.attributes["A"])])).toEqual(
      [
        ["data/map_polyline", [1, 3, 4]],
        ["data/map_point", [2]],
      ],
    );
    expect(reasons).toEqual([["severalKinds", undefined]]);
  });

  it("can have collections of geometries, whose members become records", () => {
    const geometry: Geometry = {
      type: "GeometryCollection",
      geometries: [POINT, { type: "GeometryCollection", geometries: [POINT] }],
    };
    const { files, reasons } = convert(collection(feature(geometry, { A: 1 })));
    expect(files[0]?.records.map(({ attributes }) => attributes)).toEqual([{ A: 1 }, { A: 1 }]);
    expect(reasons).toEqual([["splitCollection", 0]]);
  });

  it("can have geometries without positions, which are null shapes", () => {
    const { files, reasons } = convert(
      collection(feature({ type: "Polygon", coordinates: [] }), feature(POINT)),
    );
    expect(files[0]?.records.map(({ shape }) => shape?.type)).toEqual([undefined, "point"]);
    expect(reasons).toEqual([["noPositions", 0]]);
  });
});

describe("what a shapefile cannot have", () => {
  it("lists and objects become text", () => {
    const { files, reasons } = convert(feature(POINT, { A: [1, 2], B: { c: null }, D: null }));
    expect(files[0]?.records[0]?.attributes).toEqual({ A: "[1,2]", B: '{"c":null}', D: null });
    expect(reasons).toEqual([
      ["nestedValue", 0],
      ["nestedValue", 0],
    ]);
  });

  it("positions of which only some have Z get 0", () => {
    const geometry: Geometry = {
      type: "LineString",
      coordinates: [
        [0, 0, 5],
        [1, 1],
      ],
    };
    const { files, reasons } = convert(geometry);
    expect(files[0]?.records[0]?.shape).toMatchObject({ z: Float64Array.of(5, 0) });
    expect(reasons).toEqual([["missingZ", 0]]);
  });

  it("an id is left out, or put into a field", () => {
    const withId = { ...feature(POINT, { A: 1 }), id: "x" };
    expect(convert(collection(withId, withId)).reasons).toEqual([["leftOutId", undefined]]);
    const { files, reasons } = convert(withId, { idField: "ID" });
    expect(files[0]?.records[0]?.attributes).toEqual({ ID: "x", A: 1 });
    expect(reasons).toEqual([]);
    // The number of the record says the same.
    expect(convert(collection({ ...withId, id: 1 })).reasons).toEqual([]);
  });
});

describe("the coordinate system", () => {
  it("is WGS 84, unless the application says another", () => {
    expect(convert(POINT).files[0]?.prj).toMatch(/^GEOGCS\["GCS_WGS_1984"/);
    expect(convert(POINT, { prj: "WKT" }).files[0]?.prj).toBe("WKT");
  });

  it.each([
    ["urn:ogc:def:crs:OGC:1.3:CRS84", []],
    ["EPSG:4326", []],
    ["urn:ogc:def:crs:EPSG::2056", [["otherCrs", undefined]]],
  ])("of an old file is told when it is another: %s", (name, expected) => {
    const old = { ...collection(feature(POINT)), crs: { type: "name", properties: { name } } };
    expect(convert(old).reasons).toEqual(expected);
    expect(convert(old, { prj: "WKT" }).reasons).toEqual([]);
  });
});
