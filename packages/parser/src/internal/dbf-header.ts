import type { DbfField } from "../dbf-types.js";
import type { Decoder } from "./decoder.js";
import type { Reporter } from "./reporter.js";

const FIXED_BYTES = 32;
const FIELD_BYTES = 32;
const NAME_BYTES = 11;
const END_OF_FIELDS = 0x0d;

/** The types of fields that are read, whatever their width is. */
const READ_TYPES = "CNFDLV";
/** Those that are not text, with the only widths that they have. */
const READ_WITH_WIDTH: ReadonlySet<string> = new Set(["I4", "B8", "Y8", "T8", "M4", "M10"]);
/** The field in which FoxPro says which values of a row are null. */
const NULL_FLAGS = "0";
/** In the flags of a field: that it can be null. */
const CAN_BE_NULL = 2;

/** Where everything is in a `.dbf`. */
export interface DbfLayout {
  /** The first byte, which tells which program wrote the file. */
  readonly version: number;
  readonly rowCount: number;
  readonly headerBytes: number;
  readonly rowBytes: number;
  /** The number for the language, which stands for an encoding. */
  readonly language: number;
  /** Where the description of each field is. */
  readonly fieldsAt: readonly number[];
}

/** A bit of a row. */
export interface PlacedBit {
  readonly offset: number;
  readonly mask: number;
}

/** A field, and where its values are in a row. */
export interface PlacedField extends DbfField {
  readonly offset: number;
  readonly isRead: boolean;
  /** Whether the program that wrote the file has it for itself. */
  readonly isOfProgram: boolean;
  /** Set when the value is null. */
  readonly nullBit?: PlacedBit;
  /** Set when the last byte of the value says how long it is. */
  readonly lengthBit?: PlacedBit;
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
  const version = view.getUint8(0);
  if ((version & 7) === 4 && (headerBytes - FIXED_BYTES - 1) % FIELD_BYTES !== 0) {
    return fail("wrongFormat", "This is a table of dBase 7, which has another format");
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
    version,
    rowCount: view.getUint32(4, true),
    headerBytes,
    rowBytes,
    language: view.getUint8(29),
    fieldsAt,
  };
}

/** Where text ends: before a zero, and without the space after it. */
export function endOfText(bytes: Uint8Array, start: number, end: number): number {
  // Most of a field is often space, so that goes first. Without `subarray`, which is slow for
  // the few bytes of a field.
  const last = withoutSpace(bytes, start, end);
  for (let at = start; at < last; at += 1) {
    if (bytes[at] === 0) {
      return withoutSpace(bytes, start, at);
    }
  }
  return last;
}

/** Where the bytes end without the spaces after them. */
function withoutSpace(bytes: Uint8Array, start: number, end: number): number {
  let last = end;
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

/** Adds the bits that say of a value that it is null, or how long it is. */
function withFlags(fields: readonly PlacedField[], canBeNull: readonly boolean[]): PlacedField[] {
  const flags = fields.find(({ type }) => type === NULL_FLAGS);
  if (flags === undefined) {
    return [...fields];
  }
  let next = 0;
  const nextBit = (): PlacedBit | undefined => {
    const index = next;
    next += 1;
    const byte = index >> 3;
    return byte < flags.width ? { offset: flags.offset + byte, mask: 1 << (index & 7) } : undefined;
  };
  return fields.map((field, i) => {
    const lengthBit = field.type === "V" || field.type === "Q" ? nextBit() : undefined;
    const nullBit = canBeNull[i] === true ? nextBit() : undefined;
    return { ...field, ...(lengthBit && { lengthBit }), ...(nullBit && { nullBit }) };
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
  const fields = fieldsAt.map((at, i): PlacedField => {
    const name = names[i] ?? "";
    const type = String.fromCharCode(bytes[at + 11] ?? 0).toUpperCase();
    const width = bytes[at + 16] ?? 0;
    const isRead = READ_TYPES.includes(type) || READ_WITH_WIDTH.has(`${type}${width}`);
    const isOfProgram = type === NULL_FLAGS;
    if (offset + width > rowBytes) {
      return to.fail(
        "wrongFormat",
        `The field ${name} is not within the ${rowBytes} bytes of a row`,
      );
    }
    if (!isRead && !isOfProgram) {
      to.report("unknownField", `The field ${name} has the type ${type}, which is not read`);
    }
    const field = { name, type, width, decimals: bytes[at + 17] ?? 0, offset, isRead, isOfProgram };
    offset += width;
    return field;
  });
  return withFlags(
    fields,
    fieldsAt.map((at) => ((bytes[at + 18] ?? 0) & CAN_BE_NULL) !== 0),
  );
}
