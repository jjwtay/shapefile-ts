/** Builds shapefiles byte by byte, also ones that break the rules, without any of the libraries. */

export const utf8 = (text) => new TextEncoder().encode(text);
/** The bytes of text in which each character is a byte. */
export const latin = (text) => Uint8Array.from(text, (character) => character.charCodeAt(0));

/** Bytes from pairs such as `["int", [1, 2]]` and `["double", [0.5]]`, all with the low byte first. */
export function bytesOf(...fields) {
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

const boxOf = (numbers) => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < numbers.length; i += 2) {
    box[0] = Math.min(box[0], numbers[i]);
    box[1] = Math.min(box[1], numbers[i + 1]);
    box[2] = Math.max(box[2], numbers[i]);
    box[3] = Math.max(box[3], numbers[i + 1]);
  }
  return numbers.length > 0 ? box : [0, 0, 0, 0];
};

export const NULL_SHAPE = bytesOf(["int", [0]]);
export const pointRecord = (x, y) => bytesOf(["int", [1]], ["double", [x, y]]);

/** A PolyLine (3) or Polygon (5). Each part is a list of x and y one after the other. */
export function partsRecord(code, parts) {
  const starts = [];
  let count = 0;
  for (const part of parts) {
    starts.push(count);
    count += part.length / 2;
  }
  const numbers = parts.flat();
  return bytesOf(
    ["int", [code]],
    ["double", boxOf(numbers)],
    ["int", [parts.length, count, ...starts]],
    ["double", numbers],
  );
}

function header(code, size, box) {
  const view = new DataView(new ArrayBuffer(100));
  view.setInt32(0, 9994);
  view.setInt32(24, size / 2);
  view.setInt32(28, 1000, true);
  view.setInt32(32, code, true);
  box.forEach((value, i) => view.setFloat64(36 + 8 * i, value, true));
  return new Uint8Array(view.buffer);
}

function boxOfRecords(records) {
  const corners = records.flatMap((record) => {
    const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
    const code = record.length >= 4 ? view.getInt32(0, true) : 0;
    const count = code === 0 ? 0 : [1, 11, 21].includes(code) ? 2 : 4;
    return record.length < 4 + 8 * count
      ? []
      : Array.from({ length: count }, (_, i) => view.getFloat64(4 + 8 * i, true));
  });
  return boxOf(corners);
}

/** The `.shp` and `.shx` of these records. `statedBytes` is the length that the header has. */
export function shapes(code, records, { statedBytes } = {}) {
  const size = records.reduce((sum, record) => sum + 8 + record.length, 100);
  const box = boxOfRecords(records);
  const shp = new Uint8Array(size);
  const shx = new Uint8Array(100 + 8 * records.length);
  shp.set(header(code, statedBytes ?? size, box));
  shx.set(header(code, shx.length, box));
  const [main, index] = [new DataView(shp.buffer), new DataView(shx.buffer)];
  let at = 100;
  records.forEach((record, i) => {
    main.setInt32(at, i + 1);
    main.setInt32(at + 4, record.length / 2);
    index.setInt32(100 + 8 * i, at / 2);
    index.setInt32(104 + 8 * i, record.length / 2);
    shp.set(record, at + 8);
    at += 8 + record.length;
  });
  return { shp, shx };
}

/** The content of each record of a `.shp`. */
export function recordsOf(shp) {
  const view = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  const records = [];
  for (let at = 100; at + 8 <= shp.length; at += 8 + records.at(-1).length) {
    records.push(shp.slice(at + 8, at + 8 + 2 * view.getInt32(at + 4)));
  }
  return records;
}

/** The `.shx` that belongs to a `.shp`. */
export function indexOf(shp) {
  const view = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  const places = [];
  for (let at = 100; at + 8 <= shp.length; at += 8 + 2 * view.getInt32(at + 4)) {
    places.push([at / 2, view.getInt32(at + 4)]);
  }
  const shx = new Uint8Array(100 + 8 * places.length);
  shx.set(shp.subarray(0, 100));
  const index = new DataView(shx.buffer);
  index.setInt32(24, shx.length / 2);
  places.forEach(([offset, length], i) => {
    index.setInt32(100 + 8 * i, offset);
    index.setInt32(104 + 8 * i, length);
  });
  return shx;
}

/** A `.dbf`. A field is `[name, type, width, decimals]`, and a value text of single bytes, or bytes. */
export function table(
  fields,
  rows,
  { language = 0, version = 3, statedRows = rows.length, deleted = [] } = {},
) {
  // FoxPro has the place of its database, which is empty here, after the fields.
  const headerSize = 33 + 32 * fields.length + (version === 0x30 ? 263 : 0);
  const rowSize = fields.reduce((sum, [, , width]) => sum + width, 1);
  const bytes = new Uint8Array(headerSize + rowSize * rows.length + 1);
  const view = new DataView(bytes.buffer);
  bytes.set([version, 126, 12, 28]);
  view.setUint32(4, statedRows, true);
  view.setUint16(8, headerSize, true);
  view.setUint16(10, rowSize, true);
  bytes[29] = language;
  fields.forEach(([name, type, width, decimals = 0], i) => {
    bytes.set(utf8(name).subarray(0, 10), 32 + 32 * i);
    bytes.set([type.charCodeAt(0)], 43 + 32 * i);
    bytes.set([width, decimals], 48 + 32 * i);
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

/** A table with the numbers 1, 2, 3 in the field `id`. */
export const numbered = (count, options) =>
  table(
    [["id", "N", 9]],
    Array.from({ length: count }, (_, i) => [String(i + 1).padStart(9)]),
    options,
  );

/** A whole shapefile with numbered records. */
export const numberedSet = (code, records, options) => ({
  ...shapes(code, records, options),
  dbf: numbered(records.length),
  cpg: utf8("UTF-8"),
});
