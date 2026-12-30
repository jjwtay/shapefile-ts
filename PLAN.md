# Plan

Shapefiles for TypeScript: every file of the set, read and written, in browsers, workers and Node.js. Proposed on December 28, 2026. All milestones are done: shapefiles are read, whole or in part, also from zips, written, and converted to and from GeoJSON, and so is the metadata of ArcGIS, FGDC and ISO 19139. The [decisions](#decisions) are at the end.

## Recommendation

Build `shapefile-ts`, with the layout, tooling and rules of `kml-ts` and `wms-ts`.

- **There is a gap.** No library that was looked at reads all of the set, writes it, and reads only a part of a large file.
- **The binary part is written by hand.** There is no schema to generate from, unlike in the other libraries. The formats are small, and the work is in the files that do not follow them.
- **The XML part is not.** `xmlez` makes the parsers of the metadata, as in the other libraries.
- **Zip libraries stay outside.** The application chooses one, through the adapters that `kml-ts` has.

## Scope

- **All shape types, and all files of the set that are documented,** for reading and writing.
- **Reading a part:** some records, or those in a box, without loading the rest.
- **No fetching, no map libraries and no projection library.** The application gives bytes, or a function that reads a range of them, and a function that converts positions.
- **Not planned:** editing a file in place, the attribute indexes of ArcGIS (`.atx`, `.ain`, `.aih`), its geocoding indexes (`.ixs`, `.mxs`), topology, and other formats such as GeoPackage.

## What there is already

Looked at on December 28, 2026. The source of the first two was read, and only the documentation or the list of files of the others.

| Library                        | What it has                                                              | What is missing                                                                    |
| ------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `shpjs` 6.2.0                  | Zips, `.dbf`, `.cpg`, `.prj`, and holes of polygons                      | Types, writing, M values. Always converts the positions of a zip that has a `.prj` |
| `@loaders.gl/shapefile` 4.5.5  | Types, batches, Z and M                                                  | Writing and memos. Finds the other files by URL. Needs the rest of loaders.gl      |
| `shapefile` 0.6.6              | Small, and streams                                                       | No release since 2017. Its types are a separate package                            |
| `@rodeo.build/shapefile` 0.2.0 | The closest: reads and writes, with memos, `.cpg`, `.prj` and MultiPatch | New. Says that it writes only some `.prj`. Needs other packages of Rodeo           |
| `gdal3.js` 2.8.1               | GDAL, so nearly everything                                               | 42 MB unpacked, LGPL, and no release since February 2024                           |

The first two also give deleted rows of the `.dbf` as if they were there, and do not use the `.shx` to read only some records.

GDAL is the reference for behavior. Where it and the specification differ, the plan is to do what GDAL does, and to say so.

## Packages

| Package                                                             | Job                                                                                        | Source                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------- |
| `@shapefile-ts/parser`                                              | Reads and writes the set, whole or in part, and zips through `ZipAdapter`. No dependencies | Hand-written                        |
| `@shapefile-ts/geojson`                                             | Converts to GeoJSON and back. `parser` is a peer dependency                                | Hand-written                        |
| `@shapefile-ts/metadata`                                            | Reads and writes the metadata, such as `.shp.xml`                                          | Made with `xmlez`, hand-written API |
| `@shapefile-ts/zip-adapter-fflate`, `-jszip`, `-unzipit`, `-zip-js` | One `ZipAdapter` each, with that library as the only dependency                            | Hand-written, after `kml-ts`        |
| `@shapefile-ts/zip-adapter-testing`                                 | Private: the tests that each adapter passes                                                | Hand-written, after `kml-ts`        |

`@shapefile-ts/parser` has further entry points, so that an application only bundles what it uses: `/dbf` for a table alone, and `/spatial-index` for `.qix` and `.sbn`.

## Zip archives

The same as in `kml-ts`: **the parser has no zip library, and the application gives it one.**

- **`@shapefile-ts/parser` exports the interface:** `ZipAdapter` with `read`, and an optional `write`. A `ZipEntry` has `path`, `bytes({ maxBytes })` and an optional `stream`. `WritableZipAdapter` is one that has `write`.
- **Four adapters are packages of this repository:** fflate, JSZip, unzipit and zip.js. unzipit only reads. Any other library works with an adapter that the application writes.
- **The shape of the interface is that of `kml-ts`,** so that an application with both libraries can use one adapter for both. A type test checks it. The packages do not depend on each other.
- **One suite of tests for all adapters,** in `zip-adapter-testing`, as in `kml-ts`.

What is particular to shapefiles: an archive can have several of them, in folders, with names in upper case and with the `__MACOSX` files of macOS. `.shz` and `.shp.zip` are zips too. Without an adapter, reading a zip is an error that says what to install.

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const [roads] = await readShapefiles(bytes, { zip: fflateAdapter });
roads.records[0]; // { number: 1, shape, attributes }
```

## Features

All that is needed to be complete. The number is the [milestone](#milestones).

### Geometry: `.shp`

| Feature                                                                                                                       | Read | Write |
| ----------------------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| Header: type, box, ranges of Z and M                                                                                          | 2    | 5     |
| Null, Point, MultiPoint, PolyLine and Polygon                                                                                 | 2    | 5     |
| The same with M, and with Z and M. M is optional with Z, and "no data" (below -10^38) is left out, or `NaN` in a list         | 2    | 5     |
| MultiPatch, with all six kinds of parts                                                                                       | 2    | 5     |
| Coordinates as typed arrays, so that a large file does not become millions of small arrays                                    | 2    | 5     |
| Rings sorted into polygons with their holes, also when they wind the wrong way                                                | 2    |       |
| Rings wound as the specification says, and closed                                                                             |      | 5     |
| Files that break the rules: a wrong length in the header, records with another type, parts without points, NaN, a cut-off end | 2    |       |

### Attributes: `.dbf`, `.dbt`, `.fpt` and `.cpg`

| Feature                                                                                         | Read | Write |
| ----------------------------------------------------------------------------------------------- | ---- | ----- |
| Fields with name, type, width and decimals                                                      | 3    | 5     |
| Text, numbers, dates and booleans (`C`, `N`, `F`, `D`, `L`)                                     | 3    | 5     |
| Integers that a `number` would change: an error, a `bigint` or text, as the application chooses | 3    | 5     |
| Empty values as `null`: blanks, `***`, `00000000` and `?`                                       | 3    | 5     |
| Dates as text such as `2026-12-28`, since a `Date` has a time zone                              | 3    | 5     |
| Deleted rows: left out together with their shape, or given with a mark                          | 3    |       |
| Encoding from the option, then the `.cpg`, then the language byte of the header                 | 3    |       |
| Encodings that `TextDecoder` does not have, such as code pages 437 and 850, from small tables   | 3    |       |
| UTF-8 with a `.cpg`. `TextEncoder` has no other encoding                                        |      | 5     |
| Text cut between characters, never within one                                                   |      | 5     |
| Names of at most 10 bytes that are all different, with a list of what was renamed               |      | 5     |
| Width of the fields worked out from the values                                                  |      | 5     |
| Memos (`M`), in `.dbt` and `.fpt`                                                               | 6    |       |
| Fields of FoxPro (`I`, `B`, `Y`, `T`)                                                           | 6    |       |
| A `.dbf` without a `.shp`, and a `.shp` without a `.dbf`                                        | 3    | 5     |

### Index and reading a part: `.shx`, `.qix`, `.sbn` and `.sbx`

| Feature                                                                                                        | Read | Write |
| -------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| `.shx`, and records by their number                                                                            | 4    | 5     |
| A missing or wrong `.shx`: made again from the `.shp`                                                          | 4    |       |
| Bytes, a `Blob` or `File`, or a function `read(offset, length)`, such as for HTTP range requests               | 4    |       |
| Records one after the other as an `AsyncIterable`, stopped with an `AbortSignal`                               | 4    |       |
| Requests for records that are close to each other are joined                                                   | 4    |       |
| Only some of the fields, or no attributes at all                                                               | 4    |       |
| Records in a box, from the box that each record has                                                            | 4    |       |
| `.qix`, the quadtree of MapServer and GDAL, so that only the records in the box are read                       | 4    | 6     |
| `.sbn` and `.sbx` of ArcGIS. They have no published specification, and GDAL reads them but does not write them | 6    | Never |

### Projection: `.prj` and `.qpj`

| Feature                                                                                                        | Read | Write |
| -------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| The text as it is, for `proj4` or another library                                                              | 2    | 5     |
| The WKT as a typed tree, with the name, the unit and whether it is in degrees                                  | 6    | 6     |
| The EPSG code when there is no doubt, for a small list of common systems. `undefined` otherwise, never a guess | 6    | 6     |
| A function of the application that converts the positions                                                      | 2    | 5     |

### Metadata: XML

| Feature                                                                                                     | Read | Write |
| ----------------------------------------------------------------------------------------------------------- | ---- | ----- |
| `.shp.xml` of ArcGIS: title, summary, credits, reference system and fields. The rest is kept as nodes       | 7    | 7     |
| Long names and aliases of the fields from it, used only when they fit the `.dbf`, as GDAL 3.13 does         | 7    | 7     |
| FGDC CSDGM                                                                                                  | 7    | 7     |
| ISO 19139: `.shp.iso.xml`, and the catalog of fields in `.shp.ea.iso.xml`, as the US Census Bureau has them | 8    | 8     |
| Which of these a document is, from its root and its content                                                 | 7    |       |

`.sld` files are for [sld-ts](https://github.com/jjwtay/sld-ts). The set gives every file that it does not know, by name, so nothing is lost.

### The set

| Feature                                                                                                            | Milestone |
| ------------------------------------------------------------------------------------------------------------------ | --------- |
| Files that belong together found by name, in upper and lower case, from a list of files or a zip                   | 3         |
| Zips read, with several shapefiles and folders                                                                     | 3         |
| Zips written                                                                                                       | 5         |
| `errors: "throw"` or `"report"`, and `onReport` for all that is left out or repaired, as in `xmlez`                | 2         |
| Limits: `maxBytes` for the content of zips, and counts checked against the size of the file before memory is taken | 2         |
| Attributes typed by the application, with a guard that checks them                                                 | 3         |
| GeoJSON to and from, with holes, Z, and rings wound as RFC 7946 says                                               | 3, 5      |
| Mixed GeoJSON split into one shapefile for each kind of geometry, since a shapefile has only one                   | 5         |
| An error for files that would be too large: 2 GB                                                                   | 5         |

## The XML, with xmlez

All XML goes through `xmlez`, and the application chooses the adapter (sax, `DOMParser` or fast-xml-parser). No XML is read by hand. `@shapefile-ts/metadata` has an entry point for each format, because their sizes differ so much.

**Tried** with `xmlez` 0.19 and 0.18 on two metadata documents of ArcGIS servers and two of the US Census Bureau:

| Format     | Types from                        | Generated parser, gzipped source | Result                                                                                  |
| ---------- | --------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| ArcGIS     | Written by hand with `@xml*` tags | 6 kB                             | Both documents read with no reports, with 198 and 24 fields, and the same after writing |
| FGDC CSDGM | Its XSD, with `xsd-codegen`       | 33 kB                            | Generates with 3 warnings. Rejects most real documents, see below                       |
| ISO 19139  | Its XSDs, with `xsd-codegen`      | 189 kB                           | Both documents read with nothing dropped, after a change of the root as below           |

What this means:

- **ArcGIS needs types of its own.** Its documents have the root of FGDC, `metadata`, but the FGDC parser rejects both, since they have no `idinfo`. No schema of the format was found. So the types are written by hand from real documents, and `@xmlAny` keeps what they do not name. The trial types only named the fields.
- **The Census Bureau has the root `gmi:MI_Metadata`,** from ISO 19115-2. The trial renamed it to `gmd:MD_Metadata`. The schema of `gmi` has to be added, and some of its imports answered with 404.
- **ISO 19139 is smaller than in the trial:** 65 kB, with `gmi` and the catalog of fields. The schemas are changed as those of FGDC are, only the times of GML are used, and both documents share one module. The copies of OGC replace the imports that are gone.
- **The schema of FGDC is too strict for real files.** It rejected 14 of 31 metadata documents of shapefiles, and lost content of the others. So it is changed before types are made from it: nothing is required, other content is kept, and lists of values are text. All of the documents are read then, and the parser is 24 kB instead of 33 kB.
- **FGDC loses the order of repeated groups** in two types, which none of the documents has.
- **Schemas:** each license is checked before a copy goes into `schemas/`. Those that may not be copied are downloaded and checked against pinned hashes, as in `kml-ts`.

## What needs care

- **Encoding is the most common complaint about shapefiles.** The language byte is 0 in all three files that were looked at, and only the `.cpg` tells. Without either, it is UTF-8 if the bytes are valid, then an encoding of Cyrillic or Greek if the text clearly is that, then Windows-1252, with a report. Encodings of Latin are not told apart. `openShapefile` cannot look at all text. It looks for Cyrillic and Greek in the first 64 KB, which come with the header, and otherwise chooses between the first and the last for each value.
- **Records are matched by position.** A deleted row or a Null shape must not move the attributes of the next one.
- **A `.shx` can be wrong** when a program edited the `.shp`. Offsets are checked against the record's own header.
- **A box is x first,** as west, south, east and north, whatever the `.prj` says.
- **Reading a part needs files that are not zipped,** and a server that answers range requests.

## Tests

- **Fixtures from GDAL.** `ogr2ogr`, in a container, writes the files, and reads back what this library writes. The expected values are committed, so that the normal tests need no container.
- **Broken files** are made by the tests, with small functions that build a file from bytes. The [test data of GDAL](https://github.com/OSGeo/gdal/tree/master/autotest/ogr/data/shp) says which cases exist: multipart rings, NaN, wrong `.shx`, mixed types and a `.qix` with wrong numbers.
- **Real files** of the US Census Bureau and Natural Earth, downloaded and cached. One of 15 MB is for speed.
- **Browsers:** the tests run in a real browser too, with a `File` and a server that answers range requests.
- **Comparison** with `shpjs`, `@loaders.gl/shapefile` and `@rodeo.build/shapefile`, and other libraries, with the skill `compare-libraries`: what they read and write, speed and size.

## Milestones

Milestones 1 to 3 make 0.1.0.

1. **Set up the repository.** (Done.) The layout of `kml-ts`: workspaces, oxlint, oxfmt, Vitest, changesets, CI and VitePress.
   - Done when `npm run check` passes.
2. **Shapes.** (Done.) All types of the `.shp`, rings and holes, broken files, and the text of the `.prj`.
   - Done when each type written by GDAL gives the same geometry as GDAL reads.
3. **Attributes, zips and GeoJSON, then 0.1.0.** (Done.) The `.dbf` and `.cpg`, the set, the four zip adapters, and reading to GeoJSON.
   - Done when the files of the Census Bureau and Natural Earth give the same features as `ogr2ogr`, with each adapter.
4. **Reading a part.** (Done.) `.shx`, ranges, `.qix`, and iterating.
   - Done when a small box of a large file reads only a small part of its bytes, and gives the features that GDAL gives.
5. **Writing.** (Done.) The whole set, zips, and from GeoJSON.
   - Done when GDAL reads each type without a warning, and what is read, written and read again is the same.
6. **The rest of the binary files.** (Done.) Memos, FoxPro, `.sbn`, writing `.qix`, and the WKT of the `.prj`.
   - Done when each has a real file as a test. What none can be found for is left out.
7. **Metadata of ArcGIS and FGDC.** (Done.)
   - Done when ten real documents of each are read and written back with nothing dropped.
8. **Metadata in ISO 19139.** (Done.) Last, since it is the largest and the least used.
   - Done when the documents of the Census Bureau are read and written back with nothing dropped, without changing them first.

After milestone 4, a plugin `@map-worker/shapefile` can draw large files in [map-worker](https://github.com/jjwtay/map-worker). It has a plan of its own there.

## Risks

- **`@rodeo.build/shapefile` moves quickly.** It was compared again on December 28, 2026, before 0.1.0, and was still at 0.2.0. It is compared again before each milestone. If it has all of this by then, building on it is the better choice.
- **Another repository to maintain,** with one more copy of the shared tooling, and one more library to check for each release of `xmlez`.
- **`.sbn` is only known from the work of others.** One that does not fit what is known is not used, and `.qix` or the boxes of the records do the same.

## Decisions

Settled on December 28, 2026:

- **The name is `shapefile-ts`,** with packages in the npm scope `@shapefile-ts`. The package `shapefile-ts` on npm is by someone else and has nothing to do with it. The scope is claimed.
- **Zips are read and written as in `kml-ts`:** the application gives the library through the `ZipAdapter` interface, and this repository has a package for each of fflate, JSZip, unzipit and zip.js.
- **Reading a part comes before writing:** milestone 4, then 5.
- **ISO 19139 is built, and last:** milestone 8.
- **It joins the sign-off group of `xmlez`** from milestone 7, when it first uses `xmlez`.
