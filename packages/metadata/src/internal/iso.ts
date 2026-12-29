import { getTagName, type XmlAdapter } from "@xmlez/adapter";

import * as generated from "../generated/iso.xml.js";
import type { IsoFeatureCatalogue, IsoMetadata } from "../iso-types.js";
import type { MetadataInput, MetadataReadOptions } from "../types.js";
import { localName } from "./local-name.js";
import { parsedAdapter } from "./parsed-adapter.js";
import { readOptions } from "./read-options.js";
import { textOf } from "./text-of.js";

/**
 * Reads metadata in ISO 19139, such as the `.shp.iso.xml` of the US Census Bureau.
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
 * import { parseIsoMetadata } from "@shapefile-ts/metadata";
 * import { saxAdapter } from "@xmlez/adapter-sax";
 *
 * const metadata = parseIsoMetadata(bytes, saxAdapter);
 * const identification = metadata.identificationInfo?.[0]?.AbstractMD_Identification;
 * identification?.citation?.CI_Citation?.title?.CharacterString; // "2023 Cartographic …"
 * ```
 */
export function parseIsoMetadata(
  input: MetadataInput,
  adapter: XmlAdapter,
  options: MetadataReadOptions = {},
): IsoMetadata {
  const text = textOf(input);
  const document = adapter.parse(text);
  const parsed = parsedAdapter(document, adapter);
  return localName(getTagName(document[0])) === "MI_Metadata"
    ? generated.parseMIMetadata(text, parsed, readOptions(options))
    : generated.parseMDMetadata(text, parsed, readOptions(options));
}

/**
 * Writes metadata in ISO 19139, in the order of the standard. It is not checked
 * whether it has all that the standard requires.
 *
 * @param metadata - The metadata, such as {@link parseIsoMetadata} gives it.
 * @param adapter - Writes the XML.
 * @returns The text of the file. Save it as UTF-8.
 *
 * @example
 * ```ts
 * import { buildIsoMetadata } from "@shapefile-ts/metadata";
 *
 * const xml = buildIsoMetadata(
 *   { kind: "MD_Metadata", fileIdentifier: { CharacterString: "roads" } },
 *   saxAdapter,
 * );
 * ```
 */
export function buildIsoMetadata(metadata: IsoMetadata, adapter: XmlAdapter): string {
  return metadata.kind === "MI_Metadata"
    ? generated.buildMIMetadata(metadata, adapter)
    : generated.buildMDMetadata(metadata, adapter);
}

/**
 * Reads a catalog of features in ISO 19110: the fields of a shapefile and their
 * values, such as the `.shp.ea.iso.xml` of the US Census Bureau.
 *
 * @param input - The text or the bytes of the file.
 * @param adapter - Reads the XML, such as `saxAdapter` of `@xmlez/adapter-sax`.
 * @param options - What happens to what cannot be read.
 * @returns The catalog.
 * @throws An `XmlDataError` of `@xmlez/adapter` when it is no such document, and an
 * `XmlParseError` when it is no XML.
 *
 * @example
 * ```ts
 * import { parseIsoFeatureCatalogue } from "@shapefile-ts/metadata";
 *
 * const catalog = parseIsoFeatureCatalogue(bytes, saxAdapter);
 * const [type] = catalog.featureType ?? [];
 * type?.FC_FeatureType?.carrierOfCharacteristics?.length; // How many fields there are.
 * ```
 */
export function parseIsoFeatureCatalogue(
  input: MetadataInput,
  adapter: XmlAdapter,
  options: MetadataReadOptions = {},
): IsoFeatureCatalogue {
  return generated.parseFCFeatureCatalogue(textOf(input), adapter, readOptions(options));
}

/**
 * Writes a catalog of features in ISO 19110.
 *
 * @param catalogue - The catalog, such as {@link parseIsoFeatureCatalogue} gives it.
 * @param adapter - Writes the XML.
 * @returns The text of the file. Save it as UTF-8.
 */
export function buildIsoFeatureCatalogue(
  catalogue: IsoFeatureCatalogue,
  adapter: XmlAdapter,
): string {
  return generated.buildFCFeatureCatalogue(catalogue, adapter);
}
