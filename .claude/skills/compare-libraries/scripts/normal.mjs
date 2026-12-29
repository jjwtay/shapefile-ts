/** Brings what the libraries give into one form, so that only real differences count. */

const round = (value) => Number(Number(value).toFixed(6));

/** A ring without its start and direction, which can differ. An open one is marked. */
function ringOf(ring) {
  const keys = ring.map((position) => position.join(" "));
  const isClosed = keys.length > 1 && keys[0] === keys.at(-1);
  const around = isClosed ? keys.slice(0, -1) : keys;
  const turned = [around, around.toReversed()].map((list) => {
    const least = list.reduce((best, key, i) => (key < list[best] ? i : best), 0);
    return [...list.slice(least), ...list.slice(0, least)].join(",");
  });
  return (turned[0] < turned[1] ? turned[0] : turned[1]) + (isClosed ? "" : " OPEN");
}
const polygonOf = ([outer, ...holes]) =>
  [ringOf(outer), ...holes.map(ringOf).toSorted()].join(" - ");

const mapPositions = (value, size) =>
  value.length > 0 && typeof value[0] !== "object"
    ? value.slice(0, size).map(round)
    : value.map((item) => mapPositions(item, size));

const LISTS = {
  Point: (c) => [c],
  LineString: (c) => [c],
  Polygon: (c) => [c],
  MultiPoint: (c) => c,
  MultiLineString: (c) => c,
  MultiPolygon: (c) => c,
};

/** A geometry as text. One point is the same as a MultiPoint with one, and so for the others. */
export function geometryText(geometry, size = 2) {
  if (geometry === null || geometry === undefined) {
    return null;
  }
  const members = LISTS[geometry.type]?.(mapPositions(geometry.coordinates, size));
  if (members === undefined) {
    return `not expected: ${geometry.type}`;
  }
  const kind = geometry.type.replace("Multi", "").toLowerCase();
  const texts =
    kind === "polygon"
      ? members.map(polygonOf).toSorted()
      : members.map((member) => JSON.stringify(member));
  return `${kind}: ${texts.join(" | ")}`;
}

/** All positions of a geometry, sorted and each once. For surfaces, which can be cut in many ways. */
export function corners(geometry) {
  if (!geometry) {
    return null;
  }
  const keys = new Set();
  const collect = (value) =>
    typeof value[0] === "number" ? keys.add(value.map(round).join(" ")) : value.forEach(collect);
  collect(geometry.coordinates);
  return [...keys].toSorted();
}

const two = (number) => String(number).padStart(2, "0");

/** A value of a table. A `Date` is the day that it has in UTC or here, whichever is a midnight. */
export function valueOf(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return "an invalid date";
    }
    const isLocal = value.getUTCHours() !== 0 && value.getHours() === 0;
    return isLocal
      ? `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`
      : value.toISOString().replace("T00:00:00.000Z", "").replace(".000Z", "");
  }
  return typeof value === "number" && Number.isNaN(value) ? "NaN" : value;
}
/** Also takes `20261228`, which is what the file has, and milliseconds, for a date. */
export const dayOf = (value) =>
  String(valueOf(typeof value === "number" ? new Date(value) : value)).replace(
    /^(\d{4})(\d\d)(\d\d)$/,
    "$1-$2-$3",
  );

export const rowOf = (row) =>
  Object.fromEntries(
    Object.entries(row ?? {})
      .map(([name, value]) => [name, valueOf(value)])
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );

const nested = (text) =>
  JSON.parse(
    text
      .replaceAll("(", "[")
      .replaceAll(")", "]")
      .replaceAll(/[^[\],]+/g, (position) => `[${position.trim().split(/\s+/).join(",")}]`),
  );

/** The WKT that GDAL writes, as GeoJSON. All faces of a collection become one MultiPolygon. */
export function fromWkt(wkt) {
  if (wkt === "") {
    return null;
  }
  if (/^(?:GEOMETRYCOLLECTION|TIN)/.test(wkt)) {
    const rings = [...wkt.matchAll(/\([^()]+\)/g)].map(([ring]) => [nested(ring)]);
    return { type: "MultiPolygon", coordinates: rings };
  }
  const list = nested(wkt.slice(wkt.indexOf("(")));
  switch (/^\w+/.exec(wkt)[0]) {
    case "POINT":
      return { type: "Point", coordinates: list[0] };
    case "MULTIPOINT":
      return { type: "MultiPoint", coordinates: list.map(([position]) => position) };
    case "LINESTRING":
      return { type: "LineString", coordinates: list };
    case "MULTILINESTRING":
      return { type: "MultiLineString", coordinates: list };
    case "POLYGON":
      return { type: "Polygon", coordinates: list };
    default:
      return { type: "MultiPolygon", coordinates: list };
  }
}
