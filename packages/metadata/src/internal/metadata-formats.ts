import { getChildren, getTagName, isXmlText, type XmlAdapter } from "@xmlez/adapter";

import type { MetadataFormat, MetadataInput } from "../types.js";
import { textOf } from "./text-of.js";

/** Parts that only one of the two formats with the root `<metadata>` has. */
const OF_ARCGIS: ReadonlySet<string> = new Set(["Esri", "dataIdInfo", "refSysInfo", "mdDateSt"]);
const OF_FGDC: ReadonlySet<string> = new Set(["idinfo", "metainfo"]);
/** Roots of ISO, without their prefixes. */
const OF_ISO: Readonly<Record<string, MetadataFormat>> = {
  MD_Metadata: "iso19139",
  MI_Metadata: "iso19139",
  FC_FeatureCatalogue: "iso19110",
};

const localName = (name: string): string => name.slice(name.indexOf(":") + 1);

/**
 * Tells which formats a document of metadata has, from its root and its parts.
 *
 * @param input - The text or the bytes of the file.
 * @param adapter - Reads the XML, such as `saxAdapter` of `@xmlez/adapter-sax`.
 * @returns The formats. Many documents of ArcGIS are of FGDC too, so there can be two.
 * None when it is something else. Those of ISO can not be read yet.
 * @throws An `XmlParseError` of `@xmlez/adapter` when it is no XML.
 *
 * @example
 * ```ts
 * import { metadataFormats } from "@shapefile-ts/metadata";
 * import { saxAdapter } from "@xmlez/adapter-sax";
 *
 * metadataFormats(bytes, saxAdapter); // ["arcgis", "fgdc"]
 * ```
 */
export function metadataFormats(
  input: MetadataInput,
  adapter: XmlAdapter,
): readonly MetadataFormat[] {
  const [root] = adapter.parse(textOf(input));
  const name = getTagName(root);
  if (name !== "metadata") {
    const local = localName(name);
    const format = Object.hasOwn(OF_ISO, local) ? OF_ISO[local] : undefined;
    return format === undefined ? [] : [format];
  }
  const parts = getChildren(root).flatMap((node) => (isXmlText(node) ? [] : [getTagName(node)]));
  const has = (names: ReadonlySet<string>): boolean => parts.some((part) => names.has(part));
  return [
    ...(has(OF_ARCGIS) ? (["arcgis"] as const) : []),
    ...(has(OF_FGDC) ? (["fgdc"] as const) : []),
  ];
}
