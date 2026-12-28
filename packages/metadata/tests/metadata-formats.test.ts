import { saxAdapter } from "@xmlez/adapter-sax";
import { describe, expect, it } from "vitest";

import { metadataFormats } from "../src/index.js";
import { fixture } from "./helpers.js";

describe("metadataFormats", () => {
  it.each([
    ["arcgis/six_routes.xml", ["arcgis"]],
    ["arcgis/VG250_KRS_clean_final.xml", ["arcgis"]],
    ["arcgis/senate.xml", ["arcgis", "fgdc"]],
    ["fgdc/tl_2017_06_tract.xml", ["fgdc"]],
    ["fgdc/fgdc.xml", ["fgdc"]],
  ])("tells those of %s", (path, formats) => {
    expect(metadataFormats(fixture(path), saxAdapter)).toEqual(formats);
  });

  it.each([
    ['<gmd:MD_Metadata xmlns:gmd="http://www.isotc211.org/2005/gmd"/>', ["iso19139"]],
    ['<gmi:MI_Metadata xmlns:gmi="http://www.isotc211.org/2005/gmi"/>', ["iso19139"]],
    ['<MD_Metadata xmlns="http://www.isotc211.org/2005/gmd"/>', ["iso19139"]],
    ['<gfc:FC_FeatureCatalogue xmlns:gfc="http://www.isotc211.org/2005/gfc"/>', ["iso19110"]],
    ["<metadata/>", []],
    ["<metadata>text<constructor/></metadata>", []],
    ["<constructor/>", []],
    ["<kml><idinfo/></kml>", []],
  ])("tells those of %s", (xml, formats) => {
    expect(metadataFormats(xml, saxAdapter)).toEqual(formats);
  });
});
