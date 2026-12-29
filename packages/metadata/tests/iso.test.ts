import type { XmlReadReport } from "@xmlez/adapter";
import { fastXmlParserAdapter } from "@xmlez/adapter-fast-xml-parser";
import { saxAdapter } from "@xmlez/adapter-sax";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  buildIsoFeatureCatalogue,
  buildIsoMetadata,
  type IsoMetadata,
  metadataFormats,
  parseIsoFeatureCatalogue,
  parseIsoMetadata,
} from "../src/index.js";
import type { MDDataIdentification } from "../src/iso.js";
import { contentOf, documentsIn, fixture, withPlainNumbers } from "./helpers.js";

const documents = documentsIn("iso");
/**
 * The content without the declarations of prefixes, of which only those that are used
 * are written, and with `1` and `true` as the same.
 */
const valuesOf = (xml: string): readonly string[] =>
  contentOf(xml)
    .filter((line) => !/\/(?:@_)?xmlns(?::\w+)? = /.test(line) && !line.endsWith("xsi:nil = false"))
    .map((line) =>
      withPlainNumbers(line)
        .replace(/(gco:Boolean) = 1$/, "$1 = true")
        .replace(/(gco:Boolean) = 0$/, "$1 = false"),
    );
const isCatalogue = (bytes: Uint8Array): boolean =>
  metadataFormats(bytes, saxAdapter).includes("iso19110");

describe("the real documents", () => {
  it.each(documents)("are all kept: $name", ({ bytes }) => {
    const reports: XmlReadReport[] = [];
    const options = { onReport: (report: XmlReadReport) => reports.push(report) };
    const again = isCatalogue(bytes)
      ? buildIsoFeatureCatalogue(parseIsoFeatureCatalogue(bytes, saxAdapter, options), saxAdapter)
      : buildIsoMetadata(parseIsoMetadata(bytes, saxAdapter, options), saxAdapter);
    expect(reports).toEqual([]);
    expect(valuesOf(again)).toEqual(valuesOf(new TextDecoder().decode(bytes)));
  });

  it("are of both kinds", () => {
    expect(documents.filter(({ bytes }) => isCatalogue(bytes)).length).toBeGreaterThanOrEqual(4);
    expect(documents.filter(({ bytes }) => !isCatalogue(bytes)).length).toBeGreaterThanOrEqual(6);
  });
});

describe("parseIsoMetadata", () => {
  it("gives the parts with their types", () => {
    const metadata = parseIsoMetadata(fixture("iso/tl_2023_us_state.iso.xml"), saxAdapter);
    expect(metadata.kind).toBe("MI_Metadata");
    expect(metadata.fileIdentifier?.CharacterString).toBe("tl_2023_us_state.shp.iso.xml");
    const identification = metadata.identificationInfo?.[0]?.AbstractMD_Identification;
    expect(identification?.citation?.CI_Citation?.title?.CharacterString).toMatch(/^TIGER\/Line/);
    expect(identification?.kind).toBe("MD_DataIdentification");
    expectTypeOf<MDDataIdentification["kind"]>().toEqualTypeOf<"MD_DataIdentification">();
    expectTypeOf(metadata.fileIdentifier?.CharacterString).toEqualTypeOf<string | undefined>();
  });

  it("reads several languages", () => {
    const metadata = parseIsoMetadata(fixture("iso/FGP_HNAP.xml"), saxAdapter);
    const title =
      metadata.identificationInfo?.[0]?.AbstractMD_Identification?.citation?.CI_Citation?.title;
    expect(title).toMatchObject({ xsiType: "PT_FreeText_PropertyType" });
    expect(JSON.stringify(title)).toContain("LocalisedCharacterString");
  });

  it("keeps a code in the place of a text", () => {
    const xml =
      '<gmd:MD_Metadata xmlns:gmd="http://www.isotc211.org/2005/gmd"><gmd:language><gmd:LanguageCode codeList="x" codeListValue="ger"/></gmd:language></gmd:MD_Metadata>';
    const metadata = parseIsoMetadata(xml, saxAdapter);
    expect(metadata.language?.content).toHaveLength(1);
    expect(valuesOf(buildIsoMetadata(metadata, saxAdapter))).toEqual(valuesOf(xml));
  });

  it("reads other prefixes, and with each adapter", () => {
    const xml =
      '<MD_Metadata xmlns="http://www.isotc211.org/2005/gmd" xmlns:c="http://www.isotc211.org/2005/gco"><fileIdentifier><c:CharacterString>a</c:CharacterString></fileIdentifier></MD_Metadata>';
    for (const adapter of [saxAdapter, fastXmlParserAdapter]) {
      expect(parseIsoMetadata(xml, adapter).fileIdentifier?.CharacterString).toBe("a");
    }
  });

  it("does not take other documents", () => {
    expect(() => parseIsoMetadata("<metadata/>", saxAdapter)).toThrow(/MD_Metadata/);
    expect(() => parseIsoFeatureCatalogue("<metadata/>", saxAdapter)).toThrow(
      /FC_FeatureCatalogue/,
    );
  });
});

describe("parseIsoFeatureCatalogue", () => {
  it("gives the fields", () => {
    const catalogue = parseIsoFeatureCatalogue(
      fixture("iso/cb_2023_us_state_20m.ea.iso.xml"),
      saxAdapter,
    );
    const fields = catalogue.featureType?.[0]?.FC_FeatureType?.carrierOfCharacteristics ?? [];
    const names = JSON.stringify(fields);
    expect(fields.length).toBeGreaterThan(5);
    expect(names).toContain("STATEFP");
    // A number that has commas, for no limit.
    expect(names).toContain("9,999,999,999,999");
  });
});

describe("buildIsoMetadata", () => {
  it("writes metadata of its own", () => {
    const metadata: IsoMetadata = {
      kind: "MD_Metadata",
      fileIdentifier: { CharacterString: "roads" },
    };
    const xml = buildIsoMetadata(metadata, saxAdapter);
    expect(xml).toContain(
      "<gmd:fileIdentifier><gco:CharacterString>roads</gco:CharacterString></gmd:fileIdentifier>",
    );
    expect(parseIsoMetadata(xml, saxAdapter)).toMatchObject(metadata);
  });
});
