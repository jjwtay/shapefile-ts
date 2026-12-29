/** What differs in a browser: its own `DOMParser` and `TextDecoder`. */
import { domParserAdapter } from "@xmlez/adapter-domparser";
import { saxAdapter } from "@xmlez/adapter-sax";
import { expect, it } from "vitest";

import {
  buildArcgisMetadata,
  buildFgdcMetadata,
  buildIsoMetadata,
  metadataFormats,
  parseArcgisMetadata,
  parseFgdcMetadata,
  parseIsoMetadata,
} from "../../src/index.js";

const XML = `<?xml version="1.0" encoding="ISO-8859-1"?>
<metadata xml:lang="en"><Esri><ArcGISFormat>1.0</ArcGISFormat></Esri>
<dataIdInfo><idCitation><resTitle Sync="TRUE">Z\u00FCrich &amp; Genf</resTitle></idCitation><tpCat><TopicCatCd value="018"/></tpCat></dataIdInfo>
<idinfo><citation><citeinfo><title>Z\u00FCrich</title></citeinfo></citation><spdom><bounding><westbc>8.5</westbc></bounding></spdom></idinfo></metadata>`;
/** Each character is one byte in ISO-8859-1. */
const BYTES = Uint8Array.from(XML, (character) => character.charCodeAt(0));

it("reads and writes with the DOMParser of the browser", () => {
  expect(metadataFormats(BYTES, domParserAdapter)).toEqual(["arcgis", "fgdc"]);

  const arcgis = parseArcgisMetadata(BYTES, domParserAdapter);
  expect(arcgis.dataIdInfo?.idCitation?.resTitle).toEqual({ value: "Zürich & Genf", sync: "TRUE" });
  expect(arcgis).toEqual(parseArcgisMetadata(BYTES, saxAdapter));
  expect(parseArcgisMetadata(buildArcgisMetadata(arcgis, domParserAdapter), saxAdapter)).toEqual(
    arcgis,
  );

  const fgdc = parseFgdcMetadata(BYTES, domParserAdapter);
  expect(fgdc.idinfo?.spdom?.bounding?.westbc).toBe(8.5);
  expect(parseFgdcMetadata(buildFgdcMetadata(fgdc, domParserAdapter), saxAdapter)).toEqual(fgdc);
});

it("reads and writes ISO 19139 with it", () => {
  const xml = `<gmi:MI_Metadata xmlns:gmi="http://www.isotc211.org/2005/gmi" xmlns:gmd="http://www.isotc211.org/2005/gmd" xmlns:gco="http://www.isotc211.org/2005/gco"><gmd:fileIdentifier><gco:CharacterString>roads</gco:CharacterString></gmd:fileIdentifier><gmd:language><gmd:LanguageCode codeListValue="ger"/></gmd:language></gmi:MI_Metadata>`;
  const iso = parseIsoMetadata(xml, domParserAdapter);
  expect(iso.kind).toBe("MI_Metadata");
  expect(iso.fileIdentifier?.CharacterString).toBe("roads");
  expect(iso).toEqual(parseIsoMetadata(xml, saxAdapter));
  // Writing declares the prefixes of all parts, and the root keeps the declarations.
  const again = parseIsoMetadata(buildIsoMetadata(iso, domParserAdapter), saxAdapter);
  expect({ ...again, otherAttributes: iso.otherAttributes }).toEqual(iso);
});
