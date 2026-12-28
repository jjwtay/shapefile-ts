# @shapefile-ts/parser

Reads shapefiles in browsers, workers and Node.js, without dependencies.

So far it reads the shapes (`.shp`) and the coordinate system (`.prj`). The attributes (`.dbf`), zips, reading only a part, and writing come next: see the [plan](../../PLAN.md#milestones).

```sh
npm install @shapefile-ts/parser
```

## Read the shapes

```ts
import { readShp } from "@shapefile-ts/parser";

const { header, records } = readShp(await file.arrayBuffer());
header.type; // "polygon"
header.box; // [west, south, east, north]

for (const { number, shape } of records) {
  if (shape?.type === "point") {
    console.log(number, shape.x, shape.y);
  }
}
```

Every record is there, in the order of the file, since the attributes belong to a shape by its place. One without a shape has `null`. `type` tells the shapes apart:

| `type`         | What it has                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| `"point"`      | `x` and `y`, and `z` and `m` when the file has them                                                                 |
| `"multipoint"` | `positions`                                                                                                         |
| `"polyline"`   | `positions`, and `parts`: one or more lines                                                                         |
| `"polygon"`    | `positions`, and `parts`: the rings of one or more polygons                                                         |
| `"multipatch"` | `positions`, `parts`, and `kinds`: whether each part is a strip or a fan of triangles, or a ring. It always has `z` |

- **`positions` is a `Float64Array`** with x and y of each position one after the other, so that a large file does not become millions of small arrays. `z` and `m` are arrays with one value for each position.
- **`parts` has the index of the first position of each part.** A part ends where the next one begins.
- **`m` is `NaN` where the file says "no data",** and is left out when there is no other value.

## Polygons and their holes

A record can have several polygons, and does not say which hole is in which. `polygonsOf` tells:

```ts
import { polygonsOf } from "@shapefile-ts/parser";

for (const [outer, ...holes] of polygonsOf(shape)) {
  shape.parts[outer]; // the index of the first position of the ring around the polygon
}
```

It goes by the winding, as the specification and GDAL do: clockwise rings are polygons, and the others are holes of the smallest ring around them. When every ring of a record winds the wrong way, it reads them the other way round. A hole that is in no ring becomes a polygon.

Some files have holes that wind as their polygon does. `polygonsOf(shape, { winding: "ignore" })` goes only by which ring is in which. It is not the default, since it would make a hole of a polygon that lies upon another one.

## Convert the positions

`readPrj` gives the text of the `.prj`, and `project` converts each position while it is read. Use it with the library of your choice, such as [proj4](https://github.com/proj4js/proj4js):

```ts
import proj4 from "proj4";
import { readPrj, readShp } from "@shapefile-ts/parser";

const { forward } = proj4(readPrj(prj), "EPSG:4326");
const { records } = readShp(shp, { project: (x, y) => forward([x, y]) });
```

x comes first, before and after. The box of each shape is that of the converted positions, and `header.box` stays as it is in the file.

## Files with errors

What does no harm is repaired, such as a wrong length in the header or a part without positions. `onReport` tells about it. A record that cannot be read throws a `ShapefileError`, unless `errors` is `"report"`. Then it has no shape, and the others keep their numbers:

```ts
const { records } = readShp(bytes, {
  errors: "report",
  onReport: ({ reason, record, message }) => console.warn(reason, record, message),
});
```

A file that is cut off gives the records before that place. Counts and offsets are checked against the size of the file before memory is taken for them.

## Compared with GDAL

The tests compare every shape type with what GDAL 3.13 reads. It is different on purpose here:

- **Parts without positions are left out.** GDAL does not read such a shape.
- **A record in which all rings wind the wrong way** is read the other way round, also when the ring around the polygon comes first. GDAL can take a hole for the polygon then.
