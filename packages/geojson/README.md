# @shapefile-ts/geojson

Converts shapefiles that [`@shapefile-ts/parser`](../parser) reads to GeoJSON, as [RFC 7946](https://www.rfc-editor.org/rfc/rfc7946) describes it. Converting back comes with writing: see the [plan](../../PLAN.md#milestones).

```sh
npm install @shapefile-ts/parser @shapefile-ts/geojson
```

```ts
import { toGeoJson } from "@shapefile-ts/geojson";
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const [roads] = await readShapefiles(bytes, { zip: fflateAdapter });
if (roads !== undefined) {
  const { features } = toGeoJson(roads);
  features[0]; // { type: "Feature", id: 1, geometry, properties }
}
```

The `id` of a feature is the number of its record. `toFeature` converts one record.

## Positions in degrees

GeoJSON has longitude and latitude, and many shapefiles have meters or feet. Convert the positions [while reading](../parser#convert-the-positions). `toGeoJson` gives them as they are, and reports it when they cannot be degrees:

```ts
toGeoJson(roads, { onReport: ({ reason, message }) => console.warn(reason, message) });
```

A `.prj` in degrees can have another datum than WGS 84, such as NAD83 in the files of the US Census Bureau. The difference is often a meter or two, and is not reported.

## What becomes of the shapes

| Shape        | Geometry                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------- |
| `point`      | `Point`                                                                                       |
| `multipoint` | `MultiPoint`                                                                                  |
| `polyline`   | `LineString`, or `MultiLineString` with several parts                                         |
| `polygon`    | `Polygon`, or `MultiPolygon` with several. `winding: "ignore"` is that of `polygonsOf`        |
| `multipatch` | `MultiPolygon`, or `Polygon`: one polygon for each triangle, and for each ring with its holes |
| `null`       | `null`                                                                                        |

- **Rings are closed,** and wind counterclockwise around a polygon and clockwise around its holes. In a shapefile it is the other way round.
- **Z is kept. M is left out,** since GeoJSON has no place for it.
- **A `bigint` becomes text,** since JSON has none.
- **Records that are marked as deleted are left out.**
- **Positions that are not numbers, lines of one position and rings of two** are left out, and reported.
- **Polygons that cross the antimeridian are not cut.** RFC 7946 recommends it.
