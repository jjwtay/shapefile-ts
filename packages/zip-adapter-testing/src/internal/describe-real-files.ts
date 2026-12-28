/** Zips as their makers publish them, compared with what `ogr2ogr` makes of them. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { toGeoJson } from "@shapefile-ts/geojson";
import { readShapefiles, type ShapefileReport, type ZipAdapter } from "@shapefile-ts/parser";
import type { FeatureCollection, Geometry, Position } from "geojson";
import { describe, expect, it } from "vitest";

const FILES = [
  ["cb_2023_us_state_20m", 52, ["shp.ea.iso.xml", "shp.iso.xml", "shx"]],
  ["ne_110m_admin_0_countries", 177, ["README.html", "VERSION.txt", "shx"]],
  ["ne_110m_coastline", 134, ["README.html", "VERSION.txt", "shx"]],
  ["ne_110m_populated_places_simple", 243, ["README.html", "VERSION.txt", "shx"]],
] as const;

const fixture = (file: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../fixtures/${file}`, import.meta.url)));

/** Whether a ring is clockwise. */
function isClockwise(ring: readonly Position[]): boolean {
  const twice = ring.reduce((sum, [x = 0, y = 0], i) => {
    const [x2 = 0, y2 = 0] = ring[i + 1] ?? [x, y];
    return sum + x * y2 - x2 * y;
  }, 0);
  return twice < 0;
}

/** Rings wound as RFC 7946 says. GDAL keeps them as they are in the shapefile. */
const rewound = (polygon: Position[][]): Position[][] =>
  polygon.map((ring, i) => (isClockwise(ring) === (i === 0) ? ring.toReversed() : ring));

function rewoundGeometry(geometry: Geometry | null): Geometry | null {
  switch (geometry?.type) {
    case "Polygon":
      return { ...geometry, coordinates: rewound(geometry.coordinates) };
    case "MultiPolygon":
      return { ...geometry, coordinates: geometry.coordinates.map(rewound) };
    default:
      return geometry;
  }
}

/**
 * `value` with the numbers of `expected` where they are nearly the same. The text
 * that GDAL writes lacks the last digit of some coordinates: a file that has
 * -0.9500000000000001 gives -0.95.
 */
function snapped(value: unknown, expected: unknown): unknown {
  if (typeof value === "number" && typeof expected === "number") {
    return Math.abs(value - expected) < 2e-14 ? expected : value;
  }
  return Array.isArray(value) && Array.isArray(expected)
    ? value.map((item, i) => snapped(item, expected[i]))
    : value;
}

/** The coordinates of a geometry. */
const coordinatesOf = (geometry: Geometry | null): unknown =>
  geometry !== null && "coordinates" in geometry ? geometry.coordinates : null;

/** The features that GDAL gives. */
function expectedOf(name: string) {
  const text = new TextDecoder().decode(gunzipSync(fixture(`${name}.json.gz`)));
  const { features }: FeatureCollection<Geometry | null> = JSON.parse(text);
  return features.map(({ geometry, properties }) => ({
    type: geometry?.type,
    coordinates: coordinatesOf(rewoundGeometry(geometry)),
    properties,
  }));
}

/**
 * Declares the tests with zips of the US Census Bureau and Natural Earth, as a
 * Vitest suite.
 *
 * @param name - What the suite is called, usually the name of the adapter.
 * @param adapter - The adapter to test.
 */
export function describeRealFiles(name: string, adapter: ZipAdapter): void {
  describe(`${name} with real shapefiles`, () => {
    it.each(FILES)("gives the features that GDAL gives: %s", async (file, count, others) => {
      const reports: ShapefileReport[] = [];
      const shapefiles = await readShapefiles(fixture(`${file}.zip`), {
        zip: adapter,
        onReport: (report) => reports.push(report),
      });
      expect(shapefiles).toHaveLength(1);
      const [shapefile] = shapefiles;
      if (shapefile === undefined) {
        throw new Error("no shapefile");
      }
      expect(shapefile).toMatchObject({ name: file, encoding: "utf-8" });
      expect(shapefile.prj).toMatch(/^GEOGCS\[/);
      expect(shapefile.files.map(({ path }) => path).toSorted()).toEqual(
        others.map((extension) => `${file}.${extension}`),
      );
      const expected = expectedOf(file);
      const { features } = toGeoJson(shapefile, {
        onReport: ({ message }) => expect.unreachable(message),
      });
      expect(features).toHaveLength(count);
      expect(
        features.map(({ geometry, properties }, i) => ({
          type: geometry?.type,
          coordinates: snapped(coordinatesOf(geometry), expected[i]?.coordinates),
          properties,
        })),
      ).toEqual(expected);
      expect(reports).toEqual([]);
    });
  });
}
