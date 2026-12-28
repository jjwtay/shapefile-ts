# @shapefile-ts/metadata

Reads and writes the metadata beside a shapefile, such as the `.shp.xml`: the title, the description, who made it, and what the fields are.

```sh
npm install @shapefile-ts/metadata @xmlez/adapter-sax
```

```ts
import { parseArcgisMetadata } from "@shapefile-ts/metadata";
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";
import { saxAdapter } from "@xmlez/adapter-sax";

const [roads] = await readShapefiles(bytes, { zip: fflateAdapter });
const file = roads?.files.find(({ path }) => path.toLowerCase().endsWith(".shp.xml"));
if (file !== undefined) {
  const metadata = parseArcgisMetadata(await file.bytes(), saxAdapter);
  metadata.dataIdInfo?.idCitation?.resTitle?.value; // "Roads"
}
```

[xmlez](https://github.com/jjwtay/xmlez) reads the XML, with the adapter that you give: `@xmlez/adapter-sax`, `@xmlez/adapter-domparser` for the `DOMParser` of a browser, or `@xmlez/adapter-fast-xml-parser`. The input is text, or bytes, whose encoding is the one that the document says it has.

## Which format

| Format       | Written by                           | Functions                                    | Entry point |
| ------------ | ------------------------------------ | -------------------------------------------- | ----------- |
| ArcGIS       | ArcGIS                               | `parseArcgisMetadata`, `buildArcgisMetadata` | `/arcgis`   |
| FGDC (CSDGM) | The US Census Bureau, older programs | `parseFgdcMetadata`, `buildFgdcMetadata`     | `/fgdc`     |

Both have the root `<metadata>`, and many files of ArcGIS have the parts of both. `metadataFormats` tells which a document has:

```ts
import { metadataFormats } from "@shapefile-ts/metadata";

metadataFormats(xml, saxAdapter); // ["arcgis", "fgdc"]
```

- **`parseArcgisMetadata` keeps all of any such document,** so use it to change a file and write it back.
- **`parseFgdcMetadata` has a type for each part of the standard.** It reads the parts of FGDC in a file of ArcGIS too.
- ISO 19139 is told as `"iso19139"`, and its catalog of fields as `"iso19110"`. They cannot be read yet.

The entry points `@shapefile-ts/metadata/arcgis` and `/fgdc` have one format each.

## ArcGIS

Properties have the names of the elements, and texts are in `value`:

| What              | Where                                                      |
| ----------------- | ---------------------------------------------------------- |
| Title             | `dataIdInfo.idCitation.resTitle`                           |
| Summary           | `dataIdInfo.idPurp`                                        |
| Description       | `dataIdInfo.idAbs`, often with HTML                        |
| Credits           | `dataIdInfo.idCredit`                                      |
| Tags              | `dataIdInfo.searchKeys[].keyword`                          |
| Limits of the use | `dataIdInfo.resConst[].consts[].useLimit`, often with HTML |
| Coordinate system | `refSysInfo.refSystem[].refSysID.identCode`                |
| Fields            | `eainfo.detailed[].attr`                                   |

What the types do not name is in `content` and `otherAttributes`, and is written again. ArcGIS writes a text with `sync: "TRUE"` again from the data, so leave `sync` out for text of your own.

HTML in a description is that of whoever wrote the file. Clean it before you put it into a page.

### Change a file

```ts
import { buildArcgisMetadata } from "@shapefile-ts/metadata";

const xml = buildArcgisMetadata(
  {
    ...metadata,
    dataIdInfo: { ...metadata.dataIdInfo, idPurp: { value: "All roads of 2026" } },
  },
  saxAdapter,
);
```

Save the text as UTF-8. The parts that the types name come first, and those in `content` after them.

### Whole names of the fields

A `.dbf` cuts the names of fields after 10 bytes. `fieldNames` gives the whole ones, and the aliases:

```ts
import { fieldNames } from "@shapefile-ts/metadata";

fieldNames(metadata, ["NAME", "population"]);
// [{ name: "NAME", alias: "Name of the city" }, { name: "population_2020" }]
```

It gives `undefined` when they do not fit the fields of the `.dbf`, with the rule of GDAL 3.13.

## FGDC

```ts
import { parseFgdcMetadata } from "@shapefile-ts/metadata";

const { idinfo, eainfo } = parseFgdcMetadata(xml, saxAdapter, {
  errors: "report",
  onReport: ({ path, message }) => console.warn(path, message),
});
idinfo?.citation?.citeinfo?.title; // "TIGER/Line Shapefile, 2010, …"
idinfo?.spdom?.bounding?.westbc; // -87.5
eainfo?.detailed?.[0]?.attr?.[0]?.attrdef; // "Census region code"
```

The types are made from the schema of the standard, with these differences, since real files do not follow it:

- **Nothing is required.** `buildFgdcMetadata` does not check whether a document has all that the standard wants.
- **Other elements are kept** in `content`. The marks of ArcGIS on texts, such as `Sync="TRUE"`, are not, and are reported.
- **Lists of values are text,** and their documentation has the values.
- **Numbers are numbers,** so `34.20` is written as `34.2`. One that is none, such as `REQUIRED: …` from a template, is an error. `errors: "report"` leaves it out and tells `onReport`.
