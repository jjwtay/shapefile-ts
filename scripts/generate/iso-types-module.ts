/** Generates the types of ISO 19139 and ISO 19110 from their schemas with `@xmlez/xsd-codegen`. */
import path from "node:path";

import { fastXmlParserAdapter } from "@xmlez/adapter-fast-xml-parser";
import { generateTypesFromXsd } from "@xmlez/xsd-codegen";

import { DOWNLOADED_SCHEMAS, downloadedSchema } from "./downloaded-schemas.ts";
import { lenientIso, SMALL_GML, SMALL_XLINK } from "./lenient-iso.ts";

const COPY_OF_OGC = "http://schemas.opengis.net/iso/19139/20070417/$1/$1.xsd";
/** Where the schemas import from, and nothing or a page is now. */
const MOVED = [
  /^https?:\/\/standards\.iso\.org\/ittf\/PubliclyAvailableStandards\/ISO_19139_Schemas\/(\w+)\/\w+\.xsd$/,
  /^https?:\/\/schemas\.isotc211\.org\/schemas\/19139\/-\/(\w+)\/1\.0\/\w+\.xsd$/,
];
const GML = "http://schemas.opengis.net/gml/3.2.1/gml.xsd";
/** Both documents have most of their types in common, so there is one module for them. */
const BOTH = "https://github.com/jjwtay/shapefile-ts/iso.xsd";
const BOTH_SCHEMA = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:import namespace="http://www.isotc211.org/2005/gmi" schemaLocation="http://www.isotc211.org/2005/gmi/gmi.xsd"/>
  <xs:import namespace="http://www.isotc211.org/2005/gfc" schemaLocation="http://www.isotc211.org/2005/gfc/gfc.xsd"/>
</xs:schema>`;
/** The documents. All other elements are only in them. */
const ROOTS: ReadonlySet<string> = new Set(["MD_Metadata", "MI_Metadata", "FC_FeatureCatalogue"]);

function currentLocation(location: string): string {
  if (location.endsWith("/gml.xsd")) {
    return GML;
  }
  return MOVED.reduce((current, moved) => current.replace(moved, COPY_OF_OGC), location);
}

/** The types module. Throws when the schemas cannot be represented exactly. */
export async function generateIsoTypesModule(root: string): Promise<string> {
  const cacheDir = path.join(root, "node_modules/.cache/shapefile-ts-schemas");
  const { code, diagnostics } = await generateTypesFromXsd(BOTH, {
    adapter: fastXmlParserAdapter,
    load: async (location) => {
      if (location === BOTH) {
        return BOTH_SCHEMA;
      }
      if (location === GML) {
        return SMALL_GML;
      }
      if (location.endsWith("/xlink.xsd")) {
        return SMALL_XLINK;
      }
      const current = currentLocation(location);
      const sha256 = DOWNLOADED_SCHEMAS[current];
      if (sha256 === undefined) {
        throw new Error(`${current} is not in DOWNLOADED_SCHEMAS`);
      }
      const schema = lenientIso(await downloadedSchema(current, sha256, cacheDir));
      return schema.replaceAll(
        /schemaLocation="([^"]+)"/g,
        (_, relative: string) =>
          `schemaLocation="${currentLocation(new URL(relative, current).href)}"`,
      );
    },
  });
  if (diagnostics.length > 0) {
    throw new Error(`ISO 19139 has warnings:\n  ${diagnostics.map((d) => d.message).join("\n  ")}`);
  }
  return (
    code
      .replaceAll(/^ \* @xmlRoot (\w+)\n/gm, (tag, name: string) => (ROOTS.has(name) ? tag : ""))
      // The first schema that uses the namespace has no prefix for it.
      .replaceAll("http://www.isotc211.org/2005/gfc ns1", "http://www.isotc211.org/2005/gfc gfc")
  );
}
