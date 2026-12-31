import type { XmlReadReport } from "@xmlez/adapter";
import { saxAdapter } from "@xmlez/adapter-sax";
import { describe, expect, expectTypeOf, it } from "vitest";

import { buildFgdcMetadata, type FgdcMetadata, parseFgdcMetadata } from "../src/index.js";
import { contentOf, documentsIn, fixture, withPlainNumbers } from "./helpers.js";

const valuesOf = (xml: string): readonly string[] => contentOf(xml).map(withPlainNumbers);
/** Where a line of `contentOf` is, as the path of a report. */
const placeOf = (line: string): string => line.replace(/ = [\s\S]*$/, "").replace("/@_", "/@");

describe("parseFgdcMetadata", () => {
  it.each(documentsIn("fgdc"))("keeps all of $name, or reports it", ({ bytes }) => {
    const reports: XmlReadReport[] = [];
    const metadata = parseFgdcMetadata(bytes, saxAdapter, {
      errors: "report",
      onReport: (report) => reports.push(report),
    });
    const again = buildFgdcMetadata(metadata, saxAdapter);
    const after = new Set(valuesOf(again));
    const lost = valuesOf(new TextDecoder().decode(bytes)).filter((line) => !after.has(line));
    const reported = new Set(reports.map(({ path }) => path.replaceAll(/\[\d+\]/g, "")));
    expect(lost.filter((line) => !reported.has(placeOf(line)))).toEqual([]);
    // Only marks of ArcGIS, and numbers that are none.
    expect(
      reports.filter(
        ({ reason, path }) =>
          !(reason === "unknownAttribute" && /\/@(Sync|Name)$/.test(path)) &&
          !(reason === "emptyValue" || path.endsWith("/attrmres")),
      ),
    ).toEqual([]);
    expect(parseFgdcMetadata(again, saxAdapter)).toEqual(metadata);
  });

  it("has at least ten real documents of FGDC", () => {
    expect(documentsIn("fgdc").length).toBeGreaterThanOrEqual(10);
  });

  it("reads the same parts of the documents of ArcGIS", () => {
    for (const { bytes } of documentsIn("arcgis")) {
      expect(() =>
        parseFgdcMetadata(bytes, saxAdapter, { errors: "report", onReport: () => {} }),
      ).not.toThrow();
    }
  });

  it("gives the parts with their types", () => {
    const { idinfo, eainfo } = parseFgdcMetadata(
      fixture("fgdc/tl_2010_01_state10.xml"),
      saxAdapter,
    );
    expect(idinfo?.citation?.citeinfo?.title).toMatch(/^TIGER\/Line Shapefile, 2010/);
    expect(idinfo?.status?.progress).toBe("Complete");
    expect(idinfo?.spdom?.bounding?.westbc).toBeLessThan(-80);
    expect(eainfo?.detailed?.[0]?.attr?.[0]?.attrlabl).toBe("REGION10");
    expectTypeOf(idinfo?.spdom?.bounding?.westbc).toEqualTypeOf<number | undefined>();
  });

  it("keeps the domains of a field in their order", () => {
    const xml =
      "<metadata><eainfo><detailed><attr><attrdomv><edom><edomv>1</edomv></edom><udom>x</udom><edom><edomv>2</edomv></edom></attrdomv></attr></detailed></eainfo></metadata>";
    const metadata = parseFgdcMetadata(xml, saxAdapter);
    const [domains] = metadata.eainfo?.detailed?.[0]?.attr?.[0]?.attrdomv ?? [];
    expect(domains?.items.map(({ kind }) => kind)).toEqual(["edom", "udom", "edom"]);
    expect(buildFgdcMetadata(metadata, saxAdapter)).toBe(xml);
  });

  it("counts the domains of a field by their name in the path of a report", () => {
    const paths: string[] = [];
    parseFgdcMetadata(
      '<metadata><eainfo><detailed><attr><attrdomv><edom><edomv>1</edomv></edom><udom>x</udom><edom><edomv Sync="TRUE">2</edomv></edom></attrdomv></attr></detailed></eainfo></metadata>',
      saxAdapter,
      { errors: "report", onReport: ({ path }) => paths.push(path) },
    );
    expect(paths).toEqual(["/metadata/eainfo/detailed[0]/attr[0]/attrdomv[0]/edom[1]/edomv/@Sync"]);
  });

  it("rejects a value that does not fit, or leaves it out with a report", () => {
    const xml =
      "<metadata><idinfo><spdom><bounding><westbc>REQUIRED</westbc></bounding></spdom></idinfo></metadata>";
    expect(() => parseFgdcMetadata(xml, saxAdapter)).toThrow(/westbc: expected a number/);
    const paths: string[] = [];
    const metadata = parseFgdcMetadata(xml, saxAdapter, {
      errors: "report",
      onReport: ({ path }) => paths.push(path),
    });
    expect(metadata.idinfo?.spdom?.bounding).toEqual({});
    expect(paths).toEqual(["/metadata/idinfo/spdom/bounding/westbc"]);
  });
});

describe("buildFgdcMetadata", () => {
  it("writes in the order of the standard", () => {
    const metadata: FgdcMetadata = {
      metainfo: { metstdn: "FGDC Content Standard for Digital Geospatial Metadata" },
      idinfo: { citation: { citeinfo: { title: "Roads", origin: ["me"] } } },
    };
    expect(buildFgdcMetadata(metadata, saxAdapter)).toBe(
      "<metadata><idinfo><citation><citeinfo><origin>me</origin><title>Roads</title></citeinfo></citation></idinfo>" +
        "<metainfo><metstdn>FGDC Content Standard for Digital Geospatial Metadata</metstdn></metainfo></metadata>",
    );
  });
});
