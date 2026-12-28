import type { XmlAdapter } from "@xmlez/adapter";

import type { FgdcMetadata } from "../fgdc-types.js";
import * as generated from "../generated/fgdc.xml.js";
import type { MetadataInput, MetadataReadOptions } from "../types.js";
import { readOptions } from "./read-options.js";
import { textOf } from "./text-of.js";

/**
 * Reads metadata of FGDC (CSDGM), such as that of the US Census Bureau, or the part of
 * it in a document of ArcGIS.
 *
 * @param input - The text or the bytes of the file.
 * @param adapter - Reads the XML, such as `saxAdapter` of `@xmlez/adapter-sax`.
 * @param options - What happens to what cannot be read. The marks that ArcGIS puts on
 * texts, `Sync="TRUE"`, are not kept, with a report. {@link parseArcgisMetadata} keeps
 * them.
 * @returns The metadata.
 * @throws An `XmlDataError` of `@xmlez/adapter` when it is no such document, and an
 * `XmlParseError` when it is no XML.
 *
 * @example
 * ```ts
 * import { parseFgdcMetadata } from "@shapefile-ts/metadata";
 * import { saxAdapter } from "@xmlez/adapter-sax";
 *
 * const metadata = parseFgdcMetadata(bytes, saxAdapter);
 * metadata.idinfo?.citation?.citeinfo?.title; // "TIGER/Line Shapefile, 2010, …"
 * ```
 */
export function parseFgdcMetadata(
  input: MetadataInput,
  adapter: XmlAdapter,
  options: MetadataReadOptions = {},
): FgdcMetadata {
  const { kind: _, ...metadata } = generated.parseMetadata(
    textOf(input),
    adapter,
    readOptions(options),
  );
  return metadata;
}

/**
 * Writes metadata of FGDC, in the order of the standard. It is not checked whether it
 * has all that the standard requires.
 *
 * @param metadata - The metadata, such as {@link parseFgdcMetadata} gives it.
 * @param adapter - Writes the XML.
 * @returns The text of the file. Save it as UTF-8.
 *
 * @example
 * ```ts
 * import { buildFgdcMetadata } from "@shapefile-ts/metadata";
 *
 * const xml = buildFgdcMetadata(
 *   { idinfo: { citation: { citeinfo: { title: "Roads" } } } },
 *   saxAdapter,
 * );
 * ```
 */
export function buildFgdcMetadata(metadata: FgdcMetadata, adapter: XmlAdapter): string {
  return generated.buildMetadata({ kind: "metadata", ...metadata }, adapter);
}
