import type { ArcgisField, ArcgisMetadata } from "../arcgis-types.js";
import type { FieldNames } from "../field-names-types.js";

declare const TextEncoder: new () => { encode(text: string): Uint8Array };

/** Fields of ArcGIS that are not in the `.dbf`. */
const NOT_IN_DBF: ReadonlySet<string> = new Set(["OID", "Geometry"]);
/** The bytes that a name in a `.dbf` has at most. */
const MAX_BYTES = 10;
/** The start of a long name that has to be the same: the rest can be a number, to make it unique. */
const SAME_BYTES = 5;

/** Whether a field with this name can have `inTable` as its name in the `.dbf`. */
function fits(name: string, inTable: string): boolean {
  const encoder = new TextEncoder();
  const [long, short] = [encoder.encode(name), encoder.encode(inTable)];
  if (long.length < MAX_BYTES) {
    return name === inTable;
  }
  return (
    short.length < MAX_BYTES ||
    long.subarray(0, SAME_BYTES).every((byte, index) => byte === short[index])
  );
}

function namesOf({ attrlabl, attalias }: ArcgisField): FieldNames {
  const name = attrlabl?.value ?? "";
  const alias = attalias?.value ?? "";
  return { name, ...(alias !== "" && alias !== name && { alias }) };
}

/**
 * The whole names of the fields, and their aliases, from the metadata. A `.dbf` cuts
 * names after 10 bytes. They are only used when they fit all of the fields of the
 * `.dbf`, with the rule of GDAL 3.13.
 *
 * @param metadata - The metadata of the shapefile.
 * @param inTable - The names in the `.dbf`, in their order.
 * @returns The names in the same order, or `undefined` when the metadata has none, or
 * when they are of other fields.
 *
 * @example
 * ```ts
 * import { fieldNames, parseArcgisMetadata } from "@shapefile-ts/metadata";
 *
 * const metadata = parseArcgisMetadata(bytes, saxAdapter);
 * fieldNames(metadata, ["NAME", "population"]);
 * // [{ name: "NAME", alias: "Name" }, { name: "population_2020" }]
 * ```
 */
export function fieldNames(
  metadata: ArcgisMetadata,
  inTable: readonly string[],
): readonly FieldNames[] | undefined {
  const names = (metadata.eainfo?.detailed?.[0]?.attr ?? [])
    .filter(({ attrtype }) => !NOT_IN_DBF.has(attrtype?.value ?? ""))
    .map(namesOf);
  const isOfTable =
    names.length > 0 &&
    names.length === inTable.length &&
    names.every(({ name }, index) => fits(name, inTable[index] ?? ""));
  return isOfTable ? names : undefined;
}
