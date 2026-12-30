# @shapefile-ts/parser

Reads and writes shapefiles in browsers, workers and Node.js, without dependencies.

It has the shapes (`.shp`), the attributes (`.dbf` with its `.cpg`), the coordinate system (`.prj`), and zips, whole or [only a part](#read-a-part-of-a-large-file). It also [writes](#write-shapefiles) them. The [plan](../../PLAN.md#milestones) has what comes next.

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

## Read a part of a large file

`openShapefile` reads the headers, and then only the records that you ask for:

```ts
import { openShapefile } from "@shapefile-ts/parser";

const roads = await openShapefile({ shp, shx, dbf, cpg, prj, qix });
roads.count; // 1250000

const road = await roads.record(1000);
for await (const { shape, attributes } of roads.records({ box: [7, 46, 8, 47] })) {
  // as they are read
}
```

Each file is its bytes, a `Blob` or `File`, or a function that reads a range. `openShapefiles` finds the files that belong together in a list, such as those of an `<input>`:

```ts
const [roads] = await openShapefiles(input.files ?? []);
```

`records` takes:

- **`box`:** only the records whose box touches it, in the coordinates of the file, before `project`. A box is larger than its shape, so some shapes only come near.
- **`numbers`:** only these records, in this order.
- **`attributes: false`:** only the shapes. Nothing of the `.dbf` is read then, which can be larger than the `.shp`. Only the `.dbf` says which records are deleted, so those are among them.
- **`without`:** a function that says for which numbers nothing is read or given. A map that keeps its shapes reads only the new ones with it when it is moved.
- **`signal`:** an `AbortSignal` that stops the reading. To leave the loop with `break` stops it too.

The option `fields` of `openShapefile` names the fields to read, and the others are those of `readShapefile`.

### From a server

This package does not fetch. Give it a function that does, from a server that answers range requests:

```ts
import type { ReadRange } from "@shapefile-ts/parser";

function httpRange(url: string): ReadRange {
  return async (offset, length, signal) => {
    const headers = { Range: `bytes=${offset}-${offset + length - 1}` };
    const response = await fetch(url, { headers, signal });
    if (response.status === 416) {
      return new Uint8Array(0); // after the end of the file
    }
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`${url} answered ${response.status}, and not with a range`);
    }
    return response.arrayBuffer();
  };
}

const roads = await openShapefile({
  shp: httpRange("https://example.com/roads.shp"),
  shx: httpRange("https://example.com/roads.shx"),
  dbf: httpRange("https://example.com/roads.dbf"),
});
```

Records that are close to each other come with one request. A zip cannot be read in parts: unpack it first.

For a server that is far away, make fewer requests, and more of them at once:

```ts
const roads = await openShapefile(sources, { requests: { maxGap: 65_536, atOnce: 8 } });
```

- **`maxGap`:** parts with at most this many bytes between them come with one request, which reads those bytes too. It is 16,384 without the option. More of it saves time when each answer takes long, and costs time when it does not.
- **`atOnce`:** how many requests for the same file can be made at the same time. It is 4 without the option.

### The index files

- **`.shx`** has the place of each record. Without it, or when it does not fit the `.shp`, the whole `.shp` is walked through once, with a report.
- **`.qix`** is the spatial index of MapServer and GDAL. Without it, the first search in a box looks at the box of every record, and later ones remember them. For a large file on a server, make one: `ogrinfo roads.shp -sql "CREATE SPATIAL INDEX ON roads"`. One that does not fit is not used, with a report. `writeQix(shp)` and the option `qix` of `writeShapefile` make one too.
- **`.sbn`** is the same of ArcGIS, and is used when there is no `.qix`. The `.sbx` is not needed.

### Encodings without a `.cpg`

`readShapefile` looks at all of the text to [guess the encoding](#encodings) when no file names it. `openShapefile` looks at the first 64 KB of the `.dbf`, which come with the request for its header:

- **When they are clearly Cyrillic or Greek,** the whole file is read in that encoding: the names of the fields, all rows and the memos. `encoding` says which one it is.
- **Otherwise,** each value is UTF-8 when it can be, and Windows-1252 if not. `encoding` is left out then.

So a file whose first Cyrillic or Greek text comes later has other text than with `readShapefile`. The same is true when such text is only in the memos, which are in a file of their own. Give the option `encoding` for those. When it or a file names the encoding, only the header is read.

## Write shapefiles

`writeShapefiles` makes a zip, with an adapter that writes:

```ts
import { type NamedShapefileInput, writeShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const cities: NamedShapefileInput = {
  path: "cities",
  prj: wkt,
  records: [
    { shape: { type: "point", x: 7.45, y: 46.95 }, attributes: { NAME: "Bern", POP: 134290 } },
  ],
};
const bytes = await writeShapefiles([cities], { zip: fflateAdapter });
```

`writeShapefile(cities)` gives the content of the files without a zip, as `files.shp`, `files.shx`, `files.dbf`, `files.cpg` and `files.prj`. `writeShp` and `writeDbf` write only the shapes or only a table. For GeoJSON, see [`fromGeoJson`](../geojson#from-geojson).

What was read can be written as it is, with its other files, such as the `.shp.xml`. An index, such as a `.qix`, is left out with a report, since it would not fit.

- **Boxes are worked out,** and rings are closed and wound as the specification says. Your shapes are not changed.
- **A file has one kind of shapes.** Without `type` it is that of the first one, and another kind is an error.
- **When only some shapes have Z,** the others get 0, with a report. An M that is missing is written as "no data".
- **`project`** converts each position. Give the `prj` that belongs to the result.
- **A file of more than 2 GB** is an error, since many programs cannot read it.

### Fields

Without `fields`, every attribute gets a field that fits its values:

| Values                                 | Field                                                      |
| -------------------------------------- | ---------------------------------------------------------- |
| Text                                   | `C`, as wide as the longest: at most 254 bytes             |
| Numbers and `bigint`                   | `N` with the decimals that they need, or `F` with 24 bytes |
| Text such as `2026-12-28` in every row | `D`                                                        |
| `true` and `false`                     | `L`                                                        |
| Several of these                       | `C`, with a report                                         |

To choose, name the fields with what matters to you:

```ts
const { dbf, cpg, renamed } = writeDbf({
  fields: [{ name: "NAME", type: "C", width: 40 }, { name: "POP" }],
  records: [{ attributes: { NAME: "Bern", POP: 134290 } }],
});
```

- **Fields of FoxPro and memos** that were read are written as the types above, since most programs read no others. A memo is cut after 254 bytes, with a report.
- **Names have at most 10 bytes,** and are all different, also without upper and lower case. `renamed` lists those that had to change, such as `population_2026` to `populati_1`.
- **Text is UTF-8,** and the `.cpg` says so. Text that is too long is cut between two characters, with a report.
- **A value that its field cannot have** is an error, or `null` with `errors: "report"`. A number with too many digits for its field is rounded, with a report.
- **Empty text is read again as `null`,** and spaces at the end are lost. The format cannot tell them apart.
- **Without any attributes,** the table gets the field `FID`, as GDAL does it, since programs need one.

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
| `M`               | The text of the memo, from the `.dbt` or `.fpt`                                          |
| `I`, `B`          | A number, in tables of FoxPro                                                            |
| `Y`               | An amount of money, as a number                                                          |
| `T`               | Text such as `2026-12-28T13:35:39`, without a time zone                                  |
| `V`               | Text                                                                                     |

An empty value is `null`. Fields of other types, such as pictures, are left out with a report. So are the tables of dBase 7, which have another format: they are an error.

- **Memos** are in a file of their own. `readShapefiles` and `openShapefiles` find it by its name. For `readDbf` and `readShapefile`, give it as `dbt` or `fpt`. Without it they are `null`, with a report.
- **Integers above 9007199254740991** lose digits as a `number`, so they are an error. With `inexactIntegers: "bigint"` or `"text"`, every value of a field that is wide enough for them is that. `"round"` takes the nearest number.
- **Deleted rows** stay in the file until a program packs it. They are left out with their shape, and the others keep their numbers. `deleted: "mark"` gives them with `deleted: true`.

### Encodings

The text is read in the encoding of the option `encoding`, else in that of the `.cpg`, else in that of the header of the `.dbf`. When none tells, it is guessed, and reported as `guessedEncoding`:

1. UTF-8, if all text can be that.
2. Windows-1251, CP866, KOI8-R or Windows-1253, if the text is clearly Cyrillic or Greek. That takes at least two different words of three letters or more.
3. Windows-1252 otherwise. Encodings of Latin are not told apart, since the same bytes are `São` in one and `Săo` in another. Text in Hebrew, Arabic, Chinese, Japanese or Korean is not guessed either.

`encoding` of the result says which one it is. Give the option `encoding` when you know it. GDAL does not guess, and gives such text as it is.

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

Many functions take the code of EPSG instead of the text. `readCrs` tells it, and whether the positions are in degrees:

```ts
import { readCrs, wktOfEpsg } from "@shapefile-ts/parser";

const crs = readCrs(roads.prj ?? "");
crs.name; // "WGS_1984_UTM_Zone_32N"
crs.isDegrees; // false
crs.unit; // { name: "Meter", factor: 1 }
crs.epsg; // 32632

wktOfEpsg(4326); // 'GEOGCS["GCS_WGS_1984",…', for the prj of a file to write
```

- **`epsg` is never a guess.** It is there when the text names it, or when all names and numbers are those of a system in a list: UTM on WGS 84, NAD83, NAD27, ETRS89 and GDA, and 35 others. `wktOfEpsg` knows the same ones.
- **`parseWkt` and `formatWkt`** read and write the text as a tree, for all else that is in it. They also take WKT 2.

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

The tests compare every shape type, and zips of the US Census Bureau and Natural Earth, with what GDAL 3.13 reads. GDAL also reads what this package writes from them, and gets the same. It is different on purpose here:

- **Memos and the fields of FoxPro** are read. GDAL gives their bytes as text.
- **Parts without positions are left out.** GDAL does not read such a shape.
- **A record in which all rings wind the wrong way** is read the other way round, also when the ring around the polygon comes first. GDAL can take a hole for the polygon then.
- **Integers that a `number` would change** are an error, unless you choose. GDAL has integers of 64 bits.
- **Text without a stated encoding** is UTF-8 when it can be. GDAL takes ISO-8859-1 when the header says 87, and otherwise gives the bytes as they are.
- **Text that is cut within a character** ends before it.
