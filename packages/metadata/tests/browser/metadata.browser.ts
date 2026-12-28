/** What differs in a browser: its own `DOMParser` and `TextDecoder`. */
import { domParserAdapter } from "@xmlez/adapter-domparser";
import { saxAdapter } from "@xmlez/adapter-sax";
import { expect, it } from "vitest";

import {
  buildArcgisMetadata,
  buildFgdcMetadata,
  metadataFormats,
  parseArcgisMetadata,
  parseFgdcMetadata,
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
