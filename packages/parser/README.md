# @shapefile-ts/parser

Reads shapefiles in browsers, workers and Node.js, without dependencies.

It reads the shapes (`.shp`), the attributes (`.dbf` with its `.cpg`), the coordinate system (`.prj`), and zips. Reading only a part, and writing, come next: see the [plan](../../PLAN.md#milestones).

```sh
npm install @shapefile-ts/parser
```

## Read whole shapefiles

A shapefile is several files with the same name. `readShapefiles` finds those that belong together, in a zip or in a list of files:

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const [cities] = await readShapefiles(bytes, { zip: fflateAdapter });
cities?.name; // "cities"
cities?.records[0];
// { number: 1, shape: { type: "point", x: 7.45, y: 46.95 }, attributes: { NAME: "Bern", POP: 134290 } }
```

The files can also be those of an `<input type="file" multiple>`, those that were dropped on a page, or any list of `{ path, bytes }`, where `bytes` can be a function that reads them:

```ts
const shapefiles = await readShapefiles(input.files ?? []);
```

- **Every shapefile is there,** also those in folders. A `.dbf` alone is one without shapes, and a `.shp` alone has no attributes.
- **`files` has the files that were not read,** such as the `.shp.xml`. Nothing is lost.
- **`prj` and `encoding`** are the text of the `.prj` and the encoding of the attributes.

`readShapefile` does the same without waiting, for the content of files that you already have: `readShapefile({ shp, dbf, cpg, prj })`.

### Zips

This package has no zip library. The application chooses one, through the option `zip`:

| Adapter                                                       | Library | Writes |
| ------------------------------------------------------------- | ------- | ------ |
| [`@shapefile-ts/zip-adapter-fflate`](../zip-adapter-fflate)   | fflate  | yes    |
| [`@shapefile-ts/zip-adapter-jszip`](../zip-adapter-jszip)     | JSZip   | yes    |
| [`@shapefile-ts/zip-adapter-unzipit`](../zip-adapter-unzipit) | unzipit | no     |
| [`@shapefile-ts/zip-adapter-zip-js`](../zip-adapter-zip-js)   | zip.js  | yes    |

For another library, write a `ZipAdapter`: an object with a `read` that lists the files. It is the same interface as in [kml-ts](https://github.com/jjwtay/kml-ts), so one adapter works for both.

A small zip can hold very large files. `maxBytes` is the most that each can have, 500 MB unless you set it. Set it lower where strangers send files.

### Types for the attributes

A function that checks the attributes gives them a type:

```ts
type City = { readonly NAME: string; readonly POP: number };

const isCity = (attributes: Attributes): attributes is City =>
  typeof attributes["NAME"] === "string" && typeof attributes["POP"] === "number";

const [cities] = await readShapefiles(files, { isAttributes: isCity });
cities?.records[0]?.attributes.POP; // number
```

A record that it does not accept is [an error](#files-with-errors).

## Attributes

`readDbf` reads a table alone. The entry point `@shapefile-ts/parser/dbf` has only that:

```ts
import { readDbf } from "@shapefile-ts/parser/dbf";

const { fields, records } = readDbf(await file.arrayBuffer(), { cpg: "UTF-8" });
fields[0]; // { name: "NAME", type: "C", width: 80, decimals: 0 }
```

| Type of the field | Value                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `C`               | Text, without the spaces after it                                                        |
| `N`, `F`          | A number                                                                                 |
| `D`               | Text such as `2026-12-28`. A `Date` would have a time zone, and be another day elsewhere |
| `L`               | `true` or `false`                                                                        |

An empty value is `null`. Fields of other types, such as memos, are left out with a report for now.

- **Integers above 9007199254740991** lose digits as a `number`, so they are an error. With `inexactIntegers: "bigint"` or `"text"`, every value of a field that is wide enough for them is that. `"round"` takes the nearest number.
- **Deleted rows** stay in the file until a program packs it. They are left out with their shape, and the others keep their numbers. `deleted: "mark"` gives them with `deleted: true`.

### Encodings

The text is read in the encoding of the option `encoding`, else in that of the `.cpg`, else in that of the header of the `.dbf`. When none tells, it is UTF-8 if all text can be that, and Windows-1252 otherwise. That is a guess, and is reported as `guessedEncoding`.

Everything that `TextDecoder` reads works, and so do the code pages of DOS that it lacks, such as 437 and 850.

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

For whole shapefiles, `projectFrom` makes the function from the `.prj` of each:

```ts
await readShapefiles(files, {
  projectFrom: (prj) => {
    if (prj === undefined) {
      return undefined; // leaves the positions as they are
    }
    const { forward } = proj4(prj, "EPSG:4326");
    return (x, y) => forward([x, y]);
  },
});
```

x comes first, before and after. The box of each shape is that of the converted positions, and so is that of a whole shapefile. The `header.box` of `readShp` stays as it is in the file.

## Files with errors

What does no harm is repaired, such as a wrong length in the header or a part without positions. `onReport` tells about it. A record that cannot be read throws a `ShapefileError`, unless `errors` is `"report"`. Then it has no shape, and the others keep their numbers:

```ts
const { records } = readShp(bytes, {
  errors: "report",
  onReport: ({ reason, record, message }) => console.warn(reason, record, message),
});
```

The same options work for all functions. In a report, `file` is the extension of the file, and `path` is where it was when there are several. A value that is not of the type of its field, such as `12abc` in a field of numbers, is `null` with a report.

A file that is cut off gives the records before that place. Counts and offsets are checked against the size of the file before memory is taken for them.

## Compared with GDAL

The tests compare every shape type, and zips of the US Census Bureau and Natural Earth, with what GDAL 3.13 reads. It is different on purpose here:

- **Parts without positions are left out.** GDAL does not read such a shape.
- **A record in which all rings wind the wrong way** is read the other way round, also when the ring around the polygon comes first. GDAL can take a hole for the polygon then.
- **Integers that a `number` would change** are an error, unless you choose. GDAL has integers of 64 bits.
- **Text without a stated encoding** is UTF-8 when it can be. GDAL takes ISO-8859-1 when the header says 87, and otherwise gives the bytes as they are.
- **Text that is cut within a character** ends before it.
