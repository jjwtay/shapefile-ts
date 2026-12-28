import type { DbfField } from "../dbf-types.js";
import type { Decoder } from "./decoder.js";
import type { Reporter } from "./reporter.js";

const FIXED_BYTES = 32;
const FIELD_BYTES = 32;
const NAME_BYTES = 11;
const END_OF_FIELDS = 0x0d;

/** The types of fields that are read. */
const READ_TYPES = "CNFDL";

/** Where everything is in a `.dbf`. */
export interface DbfLayout {
  readonly rowCount: number;
  readonly headerBytes: number;
  readonly rowBytes: number;
  /** The number for the language, which stands for an encoding. */
  readonly language: number;
  /** Where the description of each field is. */
  readonly fieldsAt: readonly number[];
}

/** A field, and where its values are in a row. */
export interface PlacedField extends DbfField {
  readonly offset: number;
  readonly isRead: boolean;
}

/** Reads where the rows and fields are. */
export function readLayout(view: DataView, { fail }: Reporter): DbfLayout {
  const size = view.byteLength;
  if (size < FIXED_BYTES + 1) {
    return fail("wrongFormat", `A .dbf has more than ${FIXED_BYTES} bytes`);
  }
  const headerBytes = view.getUint16(8, true);
  const rowBytes = view.getUint16(10, true);
  if (headerBytes <= FIXED_BYTES || headerBytes > size || rowBytes === 0) {
    return fail(
      "wrongFormat",
      `A header of ${headerBytes} bytes and rows of ${rowBytes} cannot be in a .dbf of ${size}`,
    );
  }
  const fieldsAt: number[] = [];
  for (
    let at = FIXED_BYTES;
    at + FIELD_BYTES <= headerBytes && view.getUint8(at) !== END_OF_FIELDS;
    at += FIELD_BYTES
  ) {
    fieldsAt.push(at);
  }
  return {
    rowCount: view.getUint32(4, true),
    headerBytes,
    rowBytes,
    language: view.getUint8(29),
    fieldsAt,
  };
}

/** Where text ends: before a zero, and without the space after it. */
export function endOfText(bytes: Uint8Array, start: number, end: number): number {
  const zero = bytes.subarray(start, end).indexOf(0);
  let last = zero === -1 ? end : start + zero;
  while (last > start && bytes[last - 1] === 0x20) {
    last -= 1;
  }
  return last;
}

/** Names that are all different: the second `A` is `A_1`, unless there is one. */
function differentNames(names: readonly string[], { report }: Reporter): string[] {
  const taken = new Set(names);
  const seen = new Set<string>();
  return names.map((name) => {
    let unique = name;
    for (let i = 1; seen.has(unique); i += 1) {
      const next = `${name}_${i}`;
      unique = taken.has(next) ? name : next;
    }
    if (unique !== name) {
      report("duplicateField", `There are several fields ${name}. One is given as ${unique}`);
    }
    seen.add(unique);
    taken.add(unique);
    return unique;
  });
}

/** Reads the names, types and sizes of the fields. */
export function readFields(
  bytes: Uint8Array,
  { fieldsAt, rowBytes }: DbfLayout,
  decoder: Decoder,
  to: Reporter,
): PlacedField[] {
  const names = differentNames(
    fieldsAt.map((at) => decoder.decode(bytes, at, endOfText(bytes, at, at + NAME_BYTES))),
    to,
  );
  // The first byte of a row says whether it is deleted.
  let offset = 1;
  return fieldsAt.map((at, i): PlacedField => {
    const name = names[i] ?? "";
    const type = String.fromCharCode(bytes[at + 11] ?? 0).toUpperCase();
    const width = bytes[at + 16] ?? 0;
    const isRead = READ_TYPES.includes(type);
    if (offset + width > rowBytes) {
      return to.fail(
        "wrongFormat",
        `The field ${name} is not within the ${rowBytes} bytes of a row`,
      );
    }
    if (!isRead) {
      to.report("unknownField", `The field ${name} has the type ${type}, which is not read`);
    }
    const field = { name, type, width, decimals: bytes[at + 17] ?? 0, offset, isRead };
    offset += width;
    return field;
  });
}
