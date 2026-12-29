/** What is generated in `packages/metadata`. */

const GENERATED = "packages/metadata/src/generated";

/** The schema of FGDC, as the US Census Bureau has it. NOAA wrote it. */
export const FGDC_SCHEMA =
  "https://meta.geo.census.gov/data/existing/decennial/GEO/GSCQB/ReleasedPerlScriptsandSchemas/XSLTSSchemsaModules/FGDCSchema/fgdc-std-001-1998.xsd";

/** The types that are generated from the schema. */
export const FGDC_TYPES = `${GENERATED}/fgdc.ts`;

/** The types of ISO 19139 and ISO 19110, from their schemas. */
export const ISO_TYPES = `${GENERATED}/iso.ts`;

/** The parsers, and the types that each is generated from. Those of ArcGIS are written by hand. */
export const PARSERS: readonly { readonly types: string; readonly parser: string }[] = [
  { types: "packages/metadata/src/arcgis-types.ts", parser: `${GENERATED}/arcgis.xml.ts` },
  { types: FGDC_TYPES, parser: `${GENERATED}/fgdc.xml.ts` },
  { types: ISO_TYPES, parser: `${GENERATED}/iso.xml.ts` },
];
