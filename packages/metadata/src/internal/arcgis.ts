import type { XmlAdapter } from "@xmlez/adapter";

import type { ArcgisMetadata } from "../arcgis-types.js";
import * as generated from "../generated/arcgis.xml.js";
import type { MetadataInput, MetadataReadOptions } from "../types.js";
import { readOptions } from "./read-options.js";
import { textOf } from "./text-of.js";

/**
 * Reads the metadata that ArcGIS writes beside a shapefile, the `.shp.xml`. It takes
 * any document with the root `<metadata>`, and keeps what the types do not name.
 *
 * @param input - The text or the bytes of the file.
 * @param adapter - Reads the XML, such as `saxAdapter` of `@xmlez/adapter-sax`.
 * @param options - What happens to what cannot be read.
 * @returns The metadata.
 * @throws An `XmlDataError` of `@xmlez/adapter` when it is no such document, and an
 * `XmlParseError` when it is no XML.
 *
 * @example
 * ```ts
 * import { parseArcgisMetadata } from "@shapefile-ts/metadata";
 * import { saxAdapter } from "@xmlez/adapter-sax";
 *
 * const metadata = parseArcgisMetadata(bytes, saxAdapter);
 * metadata.dataIdInfo?.idCitation?.resTitle?.value; // "Roads"
 * ```
 */
export function parseArcgisMetadata(
  input: MetadataInput,
  adapter: XmlAdapter,
  options: MetadataReadOptions = {},
): ArcgisMetadata {
  return generated.parseArcgisMetadata(textOf(input), adapter, readOptions(options));
}

/**
 * Writes metadata of ArcGIS. What was kept in `content` comes after the parts that
 * the types name.
 *
 * @param metadata - The metadata, such as {@link parseArcgisMetadata} gives it.
 * @param adapter - Writes the XML.
 * @returns The text of the `.shp.xml`. Save it as UTF-8.
 *
 * @example
 * ```ts
 * import { buildArcgisMetadata } from "@shapefile-ts/metadata";
 *
 * const xml = buildArcgisMetadata(
 *   { dataIdInfo: { idCitation: { resTitle: { value: "Roads" } } } },
 *   saxAdapter,
 * );
 * ```
 */
export function buildArcgisMetadata(metadata: ArcgisMetadata, adapter: XmlAdapter): string {
  return generated.buildArcgisMetadata(metadata, adapter);
}
