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

| Format                | Written by                                                     | Functions                                              | Entry point |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------------------ | ----------- |
| ArcGIS                | ArcGIS                                                         | `parseArcgisMetadata`, `buildArcgisMetadata`           | `/arcgis`   |
| FGDC (CSDGM)          | The US Census Bureau, older programs                           | `parseFgdcMetadata`, `buildFgdcMetadata`               | `/fgdc`     |
| ISO 19139             | The US Census Bureau, programs in Europe, Canada and elsewhere | `parseIsoMetadata`, `buildIsoMetadata`                 | `/iso`      |
| ISO 19110, the fields | The US Census Bureau, as `.shp.ea.iso.xml`                     | `parseIsoFeatureCatalogue`, `buildIsoFeatureCatalogue` | `/iso`      |

The first two have the root `<metadata>`, and many files of ArcGIS have the parts of both. `metadataFormats` tells which a document has:

```ts
import { metadataFormats } from "@shapefile-ts/metadata";

metadataFormats(xml, saxAdapter); // ["arcgis", "fgdc"]
```

- **`parseArcgisMetadata` keeps all of any such document,** so use it to change a file and write it back.
- **`parseFgdcMetadata` has a type for each part of the standard.** It reads the parts of FGDC in a file of ArcGIS too.
- **`"iso19139"` and `"iso19110"`** are the documents of ISO, each with functions of its own.

The entry points `@shapefile-ts/metadata/arcgis`, `/fgdc` and `/iso` have one format each. The parser of ISO is by far the largest, with about 65 kB of source when compressed.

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

## ISO

```ts
import { parseIsoMetadata } from "@shapefile-ts/metadata";

const metadata = parseIsoMetadata(xml, saxAdapter);
const identification = metadata.identificationInfo?.[0]?.AbstractMD_Identification;
identification?.citation?.CI_Citation?.title?.CharacterString; // "TIGER/Line Shapefile, Current, Nation, …"
```

Properties have the names of the elements. ISO has an element for the property and one for its type, so there are two steps for most: `citation`, then `CI_Citation`. `AbstractMD_Identification` stands for each kind of identification, and `kind` tells which it is.

The catalog of fields is a document of its own:

```ts
import { parseIsoFeatureCatalogue } from "@shapefile-ts/metadata";

const catalog = parseIsoFeatureCatalogue(xml, saxAdapter);
for (const field of catalog.featureType?.[0]?.FC_FeatureType?.carrierOfCharacteristics ?? []) {
  const attribute = field.AbstractFC_CarrierOfCharacteristics;
  if (attribute?.kind === "FC_FeatureAttribute") {
    attribute.memberName?.LocalName?.value; // "STATEFP"
    attribute.definition?.CharacterString; // "Current state Federal Information …"
  }
}
```

- **Both roots are read:** `MD_Metadata`, and `MI_Metadata` with the additions for imagery, which the Census Bureau uses.
- **Nothing is required, and other content is kept** in `content` and `otherAttributes`. A code in the place of a text is there too, such as `gmd:LanguageCode` in `language`.
- **Texts in several languages** have the `xsiType` `"PT_FreeText_PropertyType"`, with the translations in `PT_FreeText`.
- **Of GML there are only times.** Geometries are in `content`.
- **Numbers and `true` are values,** so `40.00` is written as `40`, and `1` as `true`. `errors: "report"` leaves out what is neither.
- **The types of the parts are in `@shapefile-ts/metadata/iso`,** such as `MDDataIdentification`.
- ISO 19115-3, the later format with the root `mdb:MD_Metadata`, is not read.
