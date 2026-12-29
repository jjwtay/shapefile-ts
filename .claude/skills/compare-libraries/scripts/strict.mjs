/**
 * Reads what the libraries write, by the specification alone and with none of them. It throws for
 * everything that does not fit, so it is not a reader for real files.
 */
const check = (isRight, message) => {
  if (!isRight) {
    throw new Error(message);
  }
};
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const near = (a, b) => Math.abs(a - b) < 1e-9;

/** More than 0 when the ring is counterclockwise. */
export function area(ring) {
  let sum = 0;
  for (let i = 0; i + 1 < ring.length; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

function isInside([x, y], ring) {
  let inside = false;
  for (let i = 0; i + 1 < ring.length; i += 1) {
    const [[x1, y1], [x2, y2]] = [ring[i], ring[i + 1]];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
      inside = !inside;
    }
  }
  return inside;
}

/** Clockwise rings are polygons, and the others holes in one of them. */
function polygonsOf(rings) {
  const polygons = rings.filter((ring) => area(ring) < 0).map((ring) => [ring]);
  for (const hole of rings.filter((ring) => area(ring) >= 0)) {
    const home = polygons
      .filter(([outer]) => isInside(hole[0], outer))
      .toSorted((a, b) => Math.abs(area(a[0])) - Math.abs(area(b[0])))[0];
    check(home !== undefined, "a ring that winds as a hole is in no polygon");
    home.push(hole);
  }
  return polygons;
}

function shapeOf(view, at, end) {
  const code = view.getInt32(at, true);
  if (code === 0) {
    return { code, geometry: null };
  }
  const [kind, hasZ] = [code % 10, code > 10 && code < 20];
  if (kind === 1) {
    const length = 2 + (hasZ ? 1 : 0);
    const coordinates = Array.from({ length }, (_, i) => view.getFloat64(at + 4 + 8 * i, true));
    return { code, geometry: { type: "Point", coordinates } };
  }
  const box = [0, 1, 2, 3].map((i) => view.getFloat64(at + 4 + 8 * i, true));
  const partCount = kind === 8 ? 0 : view.getInt32(at + 36, true);
  const count = view.getInt32(at + (kind === 8 ? 36 : 40), true);
  const starts = Array.from({ length: partCount }, (_, i) => view.getInt32(at + 44 + 4 * i, true));
  const first = at + (kind === 8 ? 40 : 44 + 4 * partCount);
  check(first + 16 * count <= end, "the positions do not fit in the record");
  check(!hasZ || first + 24 * count + 16 <= end, "the heights do not fit in the record");
  const positions = Array.from({ length: count }, (_, i) => [
    view.getFloat64(first + 16 * i, true),
    view.getFloat64(first + 16 * i + 8, true),
    ...(hasZ ? [view.getFloat64(first + 16 * count + 16 + 8 * i, true)] : []),
  ]);
  const found = [0, 1].map((axis) => positions.map((position) => position[axis]));
  const right = [
    Math.min(...found[0]),
    Math.min(...found[1]),
    Math.max(...found[0]),
    Math.max(...found[1]),
  ];
  const isBoxRight = box.every((value, i) => near(value, right[i]));
  if (kind === 8) {
    return { code, isBoxRight, geometry: { type: "MultiPoint", coordinates: positions } };
  }
  const parts = starts.map((start, i) => positions.slice(start, starts[i + 1]));
  if (kind === 3) {
    return { code, isBoxRight, geometry: { type: "MultiLineString", coordinates: parts } };
  }
  check(
    parts.every((ring) => ring.length >= 4 && String(ring[0]) === String(ring.at(-1))),
    "a ring is not closed",
  );
  return { code, isBoxRight, geometry: { type: "MultiPolygon", coordinates: polygonsOf(parts) } };
}

/** The geometries of a `.shp`, and whether its lengths, boxes and `.shx` are right. */
export function readStrictly({ shp, shx }) {
  const view = viewOf(shp);
  check(view.getInt32(0) === 9994, "not a .shp");
  const type = view.getInt32(32, true);
  const [records, places] = [[], []];
  let at = 100;
  while (at < shp.length) {
    check(at + 8 <= shp.length, "bytes are left after the last record");
    const length = 2 * view.getInt32(at + 4);
    check(view.getInt32(at) === records.length + 1, "the records are not numbered from 1");
    check(length >= 4 && at + 8 + length <= shp.length, "a record is longer than the file");
    const shape = shapeOf(view, at + 8, at + 8 + length);
    check(shape.code === 0 || shape.code === type, "a record has another type than the file");
    records.push(shape);
    places.push([at / 2, length / 2]);
    at += 8 + length;
  }
  const index = viewOf(shx);
  const isIndexRight =
    shx.length === 100 + 8 * places.length &&
    index.getInt32(24) * 2 === shx.length &&
    places.every(
      ([offset, length], i) =>
        index.getInt32(100 + 8 * i) === offset && index.getInt32(104 + 8 * i) === length,
    );
  const flat = records.flatMap(({ geometry }) =>
    geometry === null
      ? []
      : geometry.type === "Point"
        ? [geometry.coordinates]
        : geometry.coordinates.flat(
            geometry.type === "MultiPoint" ? 0 : geometry.type === "MultiPolygon" ? 2 : 1,
          ),
  );
  const right = [
    Math.min(...flat.map(([x]) => x)),
    Math.min(...flat.map(([, y]) => y)),
    Math.max(...flat.map(([x]) => x)),
    Math.max(...flat.map(([, y]) => y)),
  ];
  return {
    type,
    geometries: records.map(({ geometry }) => geometry),
    isLengthRight: view.getInt32(24) * 2 === shp.length,
    isIndexRight,
    areBoxesRight:
      records.every(({ isBoxRight }) => isBoxRight !== false) &&
      right.every((value, i) => near(value, view.getFloat64(36 + 8 * i, true))),
  };
}

/** The rows of a `.dbf`, with the text in the encoding of the `.cpg`, or else Windows-1252. */
export function readTableStrictly({ dbf, cpg }) {
  const view = viewOf(dbf);
  const label = cpg === undefined ? "windows-1252" : new TextDecoder().decode(cpg).trim();
  const decoder = new TextDecoder(label, { fatal: true });
  const [count, headerSize, rowSize] = [
    view.getUint32(4, true),
    view.getUint16(8, true),
    view.getUint16(10, true),
  ];
  const fields = [];
  for (let at = 32; dbf[at] !== 0x0d; at += 32) {
    check(at + 32 <= headerSize, "the fields have no end");
    // The last of the 11 bytes should be 0, but GDAL reads a name without it too.
    const end = dbf.subarray(at, at + 11).indexOf(0);
    fields.push({
      name: decoder.decode(dbf.subarray(at, at + (end === -1 ? 11 : end))),
      type: String.fromCharCode(dbf[at + 11]),
      width: dbf[at + 16],
    });
  }
  check(
    fields.reduce((sum, { width }) => sum + width, 1) === rowSize,
    "the rows have a wrong size",
  );
  check(headerSize + count * rowSize <= dbf.length, "rows are missing");
  const convert = {
    N: (text) => (text.trim() === "" || /^\*+$/.test(text) ? null : Number(text)),
    L: (text) =>
      ({ T: true, t: true, Y: true, y: true, F: false, f: false, N: false, n: false })[text] ??
      null,
    D: (text) => text.trim().replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3") || null,
  };
  convert.F = convert.N;
  const rows = Array.from({ length: count }, (_, i) => {
    let at = headerSize + i * rowSize + 1;
    return Object.fromEntries(
      fields.map(({ name, type, width }) => {
        const text = decoder.decode(dbf.subarray(at, at + width));
        at += width;
        const value = (convert[type] ?? ((other) => other.replaceAll("\0", "").trimEnd() || null))(
          text,
        );
        return [name, value];
      }),
    );
  });
  return { fields, rows };
}
