/** What GDAL makes the fixtures from: WKT of each kind of shape. An empty one is a null shape. */

/** A shapefile to make. */
export interface Source {
  readonly name: string;
  /** The value of the option `SHPT` of GDAL. */
  readonly type: string;
  readonly shapes: readonly string[];
}

const DIMENSIONS = ["", "Z", "M", "ZM"] as const;

/**
 * `text` with as many numbers in each position as the dimensions have. They are
 * all different, except in a position that closes a ring.
 */
function withDimensions(text: string, dimensions: string): string {
  let next = 0;
  return text
    .replace(/^\w+/, (type) => (dimensions === "" ? type : `${type} ${dimensions}`))
    .replaceAll(/\([^()]+\)/g, (list) => {
      const done = new Map<string, string>();
      return list.replaceAll(/-?[\d.]+ -?[\d.]+/g, (position) => {
        const extra = Array.from(dimensions, () => {
          next += 1;
          return next / 8;
        });
        const full = done.get(position) ?? [position, ...extra].join(" ");
        done.set(position, full);
        return full;
      });
    });
}

const FLAT: readonly Source[] = [
  {
    name: "point",
    type: "POINT",
    shapes: [
      "POINT (7.447819 46.94782)",
      "",
      "POINT (-180 -90)",
      "POINT (0.1 123456789.123456789)",
    ],
  },
  {
    name: "multipoint",
    type: "MULTIPOINT",
    shapes: ["MULTIPOINT ((1 2),(3.5 4.25),(-5 -6))", "", "MULTIPOINT ((7 8))"],
  },
  {
    name: "polyline",
    type: "ARC",
    shapes: [
      "LINESTRING (0 0,1 1,2.5 0.3)",
      "",
      "MULTILINESTRING ((0 0,1 0),(2 0,2 1,3 1),(5 5,6 6))",
    ],
  },
  {
    name: "polygon",
    type: "POLYGON",
    shapes: [
      "POLYGON ((0 0,0 9,9 9,9 0,0 0))",
      "",
      "POLYGON ((0 0,0 9,9 9,9 0,0 0),(1 1,2 1,2 2,1 2,1 1),(5 5,7 5,7 7,5 7,5 5))",
      "MULTIPOLYGON (((0 0,0 90,90 90,90 0,0 0),(10 10,60 10,60 60,10 60,10 10)),((20 20,20 40,40 40,40 20,20 20),(25 25,30 25,30 30,25 30,25 25)),((100 0,100 9,109 9,109 0,100 0)))",
    ],
  },
];

/** Every shapefile that GDAL makes. */
export const SOURCES: readonly Source[] = [
  ...FLAT.flatMap(({ name, type, shapes }) =>
    DIMENSIONS.map((dimensions) => ({
      name: name + dimensions.toLowerCase(),
      type: type + dimensions,
      shapes: shapes.map((shape) => shape && withDimensions(shape, dimensions)),
    })),
  ),
  {
    name: "multipatch",
    type: "MULTIPATCH",
    shapes: [
      "TIN Z (((0 0 0,0 1 0,1 0 0,0 0 0)),((0 0 0,1 0 0,0 0 1,0 0 0)),((5 5 5,6 5 5,5 6 5,5 5 5)))",
      "",
      "POLYHEDRALSURFACE Z (((0 0 0,0 9 0,9 9 0,9 0 0,0 0 0)),((0 0 0,9 0 0,9 0 9,0 0 9,0 0 0)))",
    ],
  },
];
