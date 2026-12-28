/** Builds `.shp` files from bytes, also ones that break the rules. */

/** The content of a record, without its header: the numbers in order. */
export type Field = readonly ["int" | "double", readonly number[]];

/** What to do differently from the specification. */
export interface Broken {
  readonly fileCode?: number;
  readonly version?: number;
  /** The length that the header states, in bytes. */
  readonly statedBytes?: number;
}

const HEADER = 100;

/** The bytes of a record's content. */
export function content(...fields: readonly Field[]): Uint8Array {
  const size = fields.reduce((sum, [kind, v]) => sum + v.length * (kind === "int" ? 4 : 8), 0);
  const view = new DataView(new ArrayBuffer(size));
  let at = 0;
  for (const [kind, values] of fields) {
    for (const value of values) {
      if (kind === "int") {
        view.setInt32(at, value, true);
        at += 4;
      } else {
        view.setFloat64(at, value, true);
        at += 8;
      }
    }
  }
  return new Uint8Array(view.buffer);
}

/** The content of a PolyLine or Polygon record: each part is a list of x and y. */
export function poly(code: number, parts: readonly (readonly number[])[], rest: Field[] = []) {
  const starts: number[] = [];
  let count = 0;
  for (const part of parts) {
    starts.push(count);
    count += part.length / 2;
  }
  return content(
    ["int", [code]],
    ["double", [0, 0, 0, 0]],
    ["int", [parts.length, count, ...starts]],
    ["double", parts.flat()],
    ...rest,
  );
}

/** A file of type `code` with these records. */
export function shp(
  code: number,
  records: readonly Uint8Array[],
  { fileCode = 9994, version = 1000, statedBytes }: Broken = {},
): Uint8Array {
  const size = records.reduce((sum, record) => sum + 8 + record.length, HEADER);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setInt32(0, fileCode);
  view.setInt32(24, (statedBytes ?? size) / 2);
  view.setInt32(28, version, true);
  view.setInt32(32, code, true);
  [1, 2, 3, 4, 5, 6, 7, 8].forEach((value, i) => view.setFloat64(36 + 8 * i, value, true));
  let at = HEADER;
  records.forEach((record, i) => {
    view.setInt32(at, i + 1);
    view.setInt32(at + 4, record.length / 2);
    bytes.set(record, at + 8);
    at += 8 + record.length;
  });
  return bytes;
}
