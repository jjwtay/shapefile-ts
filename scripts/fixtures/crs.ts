/** The coordinate systems whose WKT GDAL is asked for: all that `wktOfEpsg` knows. */

const zones = (zero: number, first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, i) => zero + first + i);

/** Codes of EPSG. */
export const KNOWN_CODES: readonly number[] = [
  4149,
  4150,
  4167,
  4171,
  4258,
  4267,
  4269,
  4277,
  4283,
  4289,
  4313,
  4314,
  4326,
  4490,
  4612,
  4619,
  4674,
  6668,
  7844,
  9702,
  2056,
  2154,
  2180,
  2193,
  3006,
  3035,
  3347,
  3395,
  3857,
  3978,
  5070,
  21781,
  27700,
  28992,
  31370,
  ...zones(32600, 1, 60),
  ...zones(32700, 1, 60),
  ...zones(26900, 1, 23),
  ...zones(26700, 1, 22),
  ...zones(25800, 28, 38),
  ...zones(28300, 48, 58),
  ...zones(7800, 48, 58),
];

/** Those that are also written as GDAL and WKT 2 have them. The last one has heights. */
export const OTHER_CODES: readonly number[] = [4326, 32632, 2056, 5555];
