import { domParserAdapter } from "@xmlez/adapter-domparser";
import { fastXmlParserAdapter } from "@xmlez/adapter-fast-xml-parser";
import { saxAdapter } from "@xmlez/adapter-sax";
import type { XmlReadReport } from "@xmlez/adapter";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";

import { type ArcgisMetadata, buildArcgisMetadata, parseArcgisMetadata } from "../src/index.js";
import { contentOf, documentsIn, fixture } from "./helpers.js";

const documents = [...documentsIn("arcgis"), ...documentsIn("fgdc")];

describe("parseArcgisMetadata", () => {
  it.each(documents)("keeps all of $name", ({ bytes }) => {
    const reports: XmlReadReport[] = [];
    const metadata = parseArcgisMetadata(bytes, saxAdapter, {
      onReport: (report) => reports.push(report),
    });
    expect(reports).toEqual([]);
    const again = buildArcgisMetadata(metadata, saxAdapter);
    expect(contentOf(again)).toEqual(contentOf(new TextDecoder().decode(bytes)));
    expect(parseArcgisMetadata(again, saxAdapter)).toEqual(metadata);
  });

  it("has at least ten real documents of ArcGIS", () => {
    expect(documentsIn("arcgis").length).toBeGreaterThanOrEqual(10);
  });

  it("gives the title, the summary, the credits, the coordinate system and the fields", () => {
    const { esri, dataIdInfo, refSysInfo, eainfo, mdContact } = parseArcgisMetadata(
      fixture("arcgis/TetonCountyAddresses_8_11_16.xml"),
      saxAdapter,
    );
    expect(esri?.arcGISFormat).toBe("1.0");
    expect(dataIdInfo?.idCitation?.resTitle?.value).toBe("Teton County Addresses");
    expect(dataIdInfo?.idPurp?.value).toMatch(/^To provide point locations/);
    expect(dataIdInfo?.idCredit?.[0]?.value).toMatch(/^Data maintained by/);
    expect(dataIdInfo?.searchKeys?.flatMap(({ keyword }) => keyword ?? [])[0]?.value).toBe(
      "addresses",
    );
    const [system] = refSysInfo?.refSystem ?? [];
    expect(system?.refSysID?.identCode?.code ?? system?.refSysID?.identCode?.value).toBeTruthy();
    expect(mdContact?.[0]?.rpIndName?.value).toBe("Jane Doe");
    expect(eainfo?.detailed?.[0]?.attr?.[0]).toMatchObject({
      attrlabl: { value: "OBJECTID", sync: "TRUE" },
      attrtype: { value: "OID" },
    });
    expectTypeOf(dataIdInfo?.idCredit?.[0]?.value).toEqualTypeOf<string | undefined>();
  });

  it("reads with each adapter of xmlez", () => {
    const { bytes } = documents[0] ?? { bytes: new Uint8Array() };
    const expected = parseArcgisMetadata(bytes, saxAdapter);
    expect(parseArcgisMetadata(bytes, fastXmlParserAdapter)).toEqual(expected);
    expect(parseArcgisMetadata(bytes, domParserAdapter)).toEqual(expected);
  });

  it("does not take other documents", () => {
    expect(() => parseArcgisMetadata("<kml/>", saxAdapter)).toThrow(/metadata/);
    expect(() => parseArcgisMetadata("<metadata>", saxAdapter)).toThrow();
  });
});

const title = (xml: string | Uint8Array) =>
  parseArcgisMetadata(xml, saxAdapter).dataIdInfo?.idCitation?.resTitle?.value;
const document = (encoding: string) =>
  `<?xml version="1.0"${encoding}?><metadata><dataIdInfo><idCitation><resTitle>Zürich</resTitle></idCitation></dataIdInfo></metadata>`;

describe("the encoding", () => {
  it("is UTF-8, or what the document says", () => {
    expect(title(new TextEncoder().encode(document("")))).toBe("Zürich");
    expect(title(Buffer.from(document(' encoding="ISO-8859-1"'), "latin1"))).toBe("Zürich");
  });

  it("is told by a byte order mark", () => {
    const text = document("");
    expect(title(Buffer.from(`\uFEFF${text}`, "utf8"))).toBe("Zürich");
    const utf16 = Buffer.from(`\uFEFF${text}`, "utf16le");
    expect(title(utf16)).toBe("Zürich");
    expect(title(Buffer.from(utf16).swap16())).toBe("Zürich");
    expect(title(`\uFEFF${text}`)).toBe("Zürich");
  });
});

describe("buildArcgisMetadata", () => {
  it("writes metadata of its own", () => {
    const metadata: ArcgisMetadata = {
      esri: { arcGISFormat: "1.0" },
      dataIdInfo: { idCitation: { resTitle: { value: "Roads & paths" } } },
      eainfo: { detailed: [{ name: "roads", attr: [{ attrlabl: { value: "population_2020" } }] }] },
    };
    expect(buildArcgisMetadata(metadata, saxAdapter)).toBe(
      "<metadata><Esri><ArcGISFormat>1.0</ArcGISFormat></Esri><dataIdInfo><idCitation><resTitle>Roads &amp; paths</resTitle></idCitation></dataIdInfo>" +
        '<eainfo><detailed Name="roads"><attr><attrlabl>population_2020</attrlabl></attr></detailed></eainfo></metadata>',
    );
  });
});

beforeAll(() => {
  vi.stubGlobal("DOMParser", DOMParser);
  vi.stubGlobal("XMLSerializer", XMLSerializer);
});
