/** Builds `.dbf` files, also ones that break the rules. */

/** A field: its name, type, width and decimals. */
export type FieldSpec = readonly [name: string, type: string, width: number, decimals?: number];

/** What to do differently from the specification. */
export interface BrokenDbf {
  /** The number for the language in the header. */
  readonly language?: number;
  /** The number of rows that the header states. */
  readonly statedRows?: number;
  /** Bytes between the fields and the first row. */
  readonly padding?: number;
  /** The rows that are deleted, from 0. */
  readonly deleted?: readonly number[];
}

/** The bytes of text in which each character is a byte. */
export const latin = (text: string): Uint8Array =>
  Uint8Array.from(text, (character) => character.charCodeAt(0));

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Text as bytes in an encoding with one byte for each character. */
export function bytesIn(encoding: string, text: string): Uint8Array {
  const decoder = new TextDecoder(encoding);
  const characters = Array.from({ length: 256 }, (_, byte) => decoder.decode(Uint8Array.of(byte)));
  return Uint8Array.from(text, (character) => {
    const byte = characters.indexOf(character);
    if (byte === -1) {
      throw new Error(`${encoding} does not have ${character}`);
    }
    return byte;
  });
}

/** A file with these rows. A value that is shorter than its field is filled with spaces. */
export function dbf(
  fields: readonly FieldSpec[],
  rows: readonly (readonly (string | Uint8Array)[])[],
  { language = 0, statedRows = rows.length, padding = 0, deleted = [] }: BrokenDbf = {},
): Uint8Array {
  const headerSize = 32 + 32 * fields.length + 1 + padding;
  const rowSize = fields.reduce((sum, [, , width]) => sum + width, 1);
  const bytes = new Uint8Array(headerSize + rowSize * rows.length + 1);
  const view = new DataView(bytes.buffer);
  bytes.set([3, 126, 12, 28]);
  view.setUint32(4, statedRows, true);
  view.setUint16(8, headerSize, true);
  view.setUint16(10, rowSize, true);
  bytes[29] = language;
  fields.forEach(([name, type, width, decimals = 0], i) => {
    const at = 32 + 32 * i;
    bytes.set(utf8(name).subarray(0, 11), at);
    bytes[at + 11] = type.charCodeAt(0);
    bytes[at + 16] = width;
    bytes[at + 17] = decimals;
  });
  bytes[32 + 32 * fields.length] = 0x0d;
  rows.forEach((row, i) => {
    let at = headerSize + rowSize * i;
    bytes[at] = deleted.includes(i) ? 0x2a : 0x20;
    at += 1;
    fields.forEach(([, , width], j) => {
      const value = row[j] ?? "";
      bytes.fill(0x20, at, at + width);
      bytes.set((typeof value === "string" ? latin(value) : value).subarray(0, width), at);
      at += width;
    });
  });
  bytes[bytes.length - 1] = 0x1a;
  return bytes;
}
