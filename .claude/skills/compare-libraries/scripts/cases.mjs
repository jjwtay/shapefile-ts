/**
 * What every library is asked. The answers come from GDAL, whose files are in the tests of this
 * repository, or were worked out by hand from the specification. A case is
 * `{ ask(tool), expected }`. When `mayRefuse` is set, an error is a right answer too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { gunzipSync } from "node:zlib";

import { strToU8, unzipSync, zipSync } from "fflate";

import {
  bytesOf,
  indexOf,
  latin,
  numbered,
  numberedSet,
  partsRecord,
  pointRecord,
  recordsOf,
  shapes,
  table,
  utf8,
} from "./files.mjs";
import { corners, dayOf, fromWkt, geometryText, rowOf, valueOf } from "./normal.mjs";
import { area, readStrictly, readTableStrictly } from "./strict.mjs";

const PACKAGES = process.env.SHAPEFILE_PACKAGES;
const FIXTURES = join(PACKAGES, "parser/tests/fixtures");
const ZIPS = join(PACKAGES, "zip-adapter-testing/fixtures");
const bytes = (path) => new Uint8Array(readFileSync(path));

const texts = (features, size) => features.map(({ geometry }) => geometryText(geometry, size));
const ids = (features) =>
  features.map(({ properties }) => valueOf(properties?.id ?? properties?.ID));

// Shapes ---------------------------------------------------------------------

const gdal = Object.fromEntries(
  readdirSync(join(FIXTURES, "gdal"))
    .filter((file) => file.endsWith(".shp"))
    .map((file) => {
      const name = file.slice(0, -4);
      const shp = bytes(join(FIXTURES, "gdal", file));
      const geometries = readFileSync(join(FIXTURES, "gdal", `${name}.csv`), "utf8")
        .trimEnd()
        .split(/\r?\n/)
        .slice(1)
        .map((line) => fromWkt(/^"([^"]*)"/.exec(line)?.[1] ?? ""));
      const cpg = utf8("UTF-8");
      const files = { shp, shx: indexOf(shp), dbf: numbered(geometries.length), cpg };
      // The records that have no shape have a case of their own, since some libraries stop there.
      const records = recordsOf(shp).filter((_, i) => geometries[i] !== null);
      const filled = numberedSet(shp[32], records);
      return [name, { files, filled, geometries: geometries.filter(Boolean) }];
    }),
);

// What the libraries write is judged by our strict reader, so that has to agree with GDAL first.
for (const [name, { files, geometries }] of Object.entries(gdal)) {
  const size = /z/.test(name) ? 3 : 2;
  const text = (geometry) => geometryText(geometry, size);
  if (name !== "multipatch") {
    const strict = readStrictly(files);
    const found = strict.geometries.filter(Boolean).map(text).join();
    if (found !== geometries.map(text).join() || !strict.isIndexRight || !strict.areBoxesRight) {
      throw new Error(`strict.mjs does not read ${name} as GDAL does`);
    }
  }
}

const shapeCase = (name) => {
  const { filled, geometries } = gdal[name];
  const size = /z/.test(name) ? 3 : 2;
  return {
    ask: async (tool) => texts(await tool.features(filled), size),
    expected: geometries.map((geometry) => geometryText(geometry, size)),
  };
};
const sorted = (list) => list.toSorted((a, b) => a - b);
const flat = (value) => (typeof value[0] === "number" ? [value] : value.flatMap(flat));

/** In order of size, since some libraries turn the rings, and M with them. */
const measureCase = (name) => {
  const { filled, geometries } = gdal[name];
  return {
    ask: async (tool) => (await tool.measures(filled)).map(sorted),
    expected: geometries.map(({ coordinates }) =>
      sorted(flat(coordinates).map((position) => position.at(-1))),
    ),
  };
};

const SHAPES = {
  ...Object.fromEntries(
    Object.keys(gdal)
      .filter((name) => name !== "multipatch")
      .map((name) => [name, shapeCase(name)]),
  ),
  "multipatch, its corners": {
    ask: async (tool) =>
      (await tool.features(gdal.multipatch.filled)).map(({ geometry }) => corners(geometry)),
    expected: gdal.multipatch.geometries.map(corners),
  },
  "a record without a shape keeps its place": {
    ask: async (tool) => {
      const features = await tool.features(gdal.point.files);
      return [ids(features), features.findIndex(({ geometry }) => !geometry)];
    },
    expected: [[1, 2, 3, 4], 1],
  },
  "M of points": measureCase("pointm"),
  "M of lines": measureCase("polylinem"),
  "M of polygons with Z": measureCase("polygonzm"),
};

// Rings ----------------------------------------------------------------------

/** Clockwise, as a polygon winds in a shapefile. */
const square = (x, y, size) => [x, y, x, y + size, x + size, y + size, x + size, y, x, y];
/** The same the other way round. */
const turned = (ring) =>
  ring.map((_, i) => ring[ring.length - 2 - 2 * Math.floor(i / 2) + (i % 2)]);
const pairs = (ring) =>
  Array.from({ length: ring.length / 2 }, (_, i) => [ring[2 * i], ring[2 * i + 1]]);
const polygonSet = (...records) =>
  numberedSet(
    5,
    records.map((rings) => partsRecord(5, rings)),
  );
const ringCase = (rings, polygons) => ({
  ask: async (tool) => texts(await tool.features(polygonSet(rings))),
  expected: [
    geometryText({
      type: "MultiPolygon",
      coordinates: polygons.map((polygon) => polygon.map(pairs)),
    }),
  ],
});
const [big, hole, far] = [square(0, 0, 10), turned(square(2, 2, 3)), square(20, 0, 10)];
const farHole = turned(square(22, 2, 3));

const RINGS = {
  "a hole before its polygon": ringCase([hole, big], [[big, hole]]),
  "holes after both polygons": ringCase(
    [big, far, farHole, hole],
    [
      [big, hole],
      [far, farHole],
    ],
  ),
  "every ring winds the wrong way": ringCase([turned(big), turned(hole)], [[big, hole]]),
  "a hole that is in no polygon is kept": ringCase([big, farHole], [[big], [farHole]]),
  "rings wind as RFC 7946 says": {
    ask: async (tool) => {
      const [{ geometry }] = await tool.features(polygonSet([big, hole]));
      const rings = geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates[0];
      return rings.map((ring) => area(ring) > 0);
    },
    expected: [true, false],
  },
};

// Tables ---------------------------------------------------------------------

const dbase = (name, extension) => ({
  dbf: bytes(join(FIXTURES, "dbase", `${name}.dbf`)),
  ...(extension && { [extension]: bytes(join(FIXTURES, "dbase", `${name}.${extension}`)) }),
});
const LATIN = { cpg: utf8("ISO-8859-1") };
const valuesCase = (field, values, wanted, { change = valueOf, version, ...more } = {}) => ({
  ask: async (tool) =>
    (
      await tool.table({
        dbf: table(
          [["A", ...field]],
          values.map((value) => [value]),
          { version },
        ),
        ...LATIN,
      })
    ).map(({ A }) => change(A)),
  expected: wanted,
  ...more,
});
const FOXPRO = { version: 0x30 };
const eight = (write) => {
  const value = new Uint8Array(8);
  write(new DataView(value.buffer));
  return value;
};

const TABLES = {
  "text keeps the spaces before it": valuesCase(["C", 6], ["  a b "], ["  a b"]),
  numbers: valuesCase(["N", 12, 3], ["    1234.500", "      -0.125"], [1234.5, -0.125]),
  "numbers with an exponent": valuesCase(["F", 20, 8], [" 1.50000000e+003"], [1500]),
  dates: valuesCase(["D", 8], ["20261228", "19010102"], ["2026-12-28", "1901-01-02"], {
    change: dayOf,
  }),
  booleans: valuesCase(["L", 1], ["T", "y", "F", "n"], [true, true, false, false]),
  "an empty number is not 0": valuesCase(["N", 5], ["     ", "    0", "*****"], [null, 0, null]),
  "an empty date": valuesCase(["D", 8], ["        ", "00000000"], [null, null]),
  "an unknown boolean is not false": valuesCase(["L", 1], ["?", " "], [null, null]),
  "a large integer is not changed silently": valuesCase(
    ["N", 18],
    ["  9007199254740993"],
    ["9007199254740993"],
    { mayRefuse: true },
  ),
  "a deleted row": {
    ask: async (tool) =>
      (await tool.table({ dbf: numbered(3, { deleted: [1] }), ...LATIN })).map(({ id }) => id),
    expected: [1, 3],
  },
  "a deleted row goes with its shape": {
    ask: async (tool) => {
      const records = [1, 2, 3].map((x) => pointRecord(x, x));
      const files = { ...numberedSet(1, records), dbf: numbered(3, { deleted: [1] }) };
      return (await tool.features(files)).map(({ geometry, properties }) => [
        geometry.coordinates.flat()[0],
        valueOf(properties.id),
      ]);
    },
    expected: [
      [1, 1],
      [3, 3],
    ],
  },
  "memos of dBase III": {
    ask: async (tool) =>
      (await tool.table({ ...dbase("dbase_83", "dbt"), ...LATIN }))[9].DESC?.trim?.().slice(-11),
    expected: "(3lbs. 4oz)",
  },
  "memos of dBase IV": {
    ask: async (tool) =>
      (await tool.table({ ...dbase("dbase_8b", "dbt"), ...LATIN }))
        .slice(0, 2)
        .map(({ MEMO }) => MEMO?.trim?.()),
    expected: ["First memo", "Second memo"],
  },
  "memos of FoxPro": {
    ask: async (tool) =>
      (await tool.table({ ...dbase("dbase_30", "fpt"), ...LATIN }))[0].CLASSES?.replaceAll?.(
        "\r\n",
        "\n",
      ).trim(),
    expected: "Domestic Life\nWeddings",
  },
  "a table of dBase 7": {
    ask: async (tool) => {
      const [first] = await tool.table(dbase("dbase_8c"));
      return [first.Name, first.Species, first["Length CM"]];
    },
    expected: ["Clown Triggerfish", "Ballistoides conspicillum", 100],
  },
  "integers of FoxPro": valuesCase(["I", 4], [bytesOf(["int", [-70000]])], [-70000], FOXPRO),
  "doubles of FoxPro": valuesCase(["B", 8], [bytesOf(["double", [0.1]])], [0.1], FOXPRO),
  "money of FoxPro": valuesCase(
    ["Y", 8],
    [eight((view) => view.setBigInt64(0, 123450n, true))],
    [12.345],
    FOXPRO,
  ),
};

// Text -----------------------------------------------------------------------

const ENCODINGS = {
  "UTF-8": "Zürich 東京 😀",
  "ISO-8859-1": "Zürich",
  CP1250: "Łódź",
  CP1251: "Москва",
  CP437: "Málaga ½",
  CP850: "Århus ®",
  CP866: "Киев",
};
const headerCase = (language, value, text) => ({
  ask: async (tool) =>
    (await tool.table({ dbf: table([["A", "C", 20]], [[value]], { language }) }))[0].A,
  expected: text,
});
const TEXT = {
  ...Object.fromEntries(
    Object.entries(ENCODINGS).map(([name, text]) => [
      `${name}, as the .cpg says`,
      {
        ask: async (tool) => {
          const [dbf, cpg] = ["dbf", "cpg"].map((e) =>
            bytes(join(FIXTURES, "dbf", `${name}.${e}`)),
          );
          // Only the field `name`: the others are for other cases.
          const at = new DataView(dbf.buffer).getUint16(8, true) + 1;
          const own = table([["A", "C", 40]], [[dbf.slice(at, at + 40)]], { language: dbf[29] });
          return (await tool.table({ dbf: own, cpg }))[0].A;
        },
        expected: text,
      },
    ]),
  ),
  "Windows-1251, as the header says": headerCase(201, Uint8Array.of(0xef), "п"),
  "437, as the header says": headerCase(1, Uint8Array.of(0x82), "é"),
  "UTF-8 that nothing states": headerCase(0, utf8("Zürich"), "Zürich"),
  "Windows-1252 that nothing states": headerCase(0, latin("Z\u00fcrich"), "Zürich"),
  "Windows-1251 that nothing states": headerCase(
    0,
    Uint8Array.of(0xcc, 0xee, 0xf1, 0xea, 0xe2, 0xe0, 0x20, 0xd0, 0xee, 0xf1, 0xf1, 0xe8, 0xff),
    "Москва Россия",
  ),
};

// Real files, compared with what ogr2ogr makes of them -------------------------

const rowText = ({ properties }) => JSON.stringify(rowOf(properties));

const realCase = (name, size) => {
  const load = () => {
    const files = unzipSync(bytes(join(ZIPS, `${name}.zip`)));
    const { features } = JSON.parse(gunzipSync(bytes(join(ZIPS, `${name}.json.gz`))));
    return {
      files: Object.fromEntries(
        ["shp", "shx", "dbf", "cpg"].map((e) => [e, files[`${name}.${e}`]]).filter(([, b]) => b),
      ),
      features,
    };
  };
  return {
    size,
    ask: async (tool) => {
      const { files, features } = load();
      const got = await tool.features(files);
      const count = (isSame) => features.filter((want, i) => got[i] && isSame(want, got[i])).length;
      return {
        shapes: count((a, b) => geometryText(a.geometry) === geometryText(b.geometry)),
        attributes: count((a, b) => rowText(a) === rowText(b)),
      };
    },
    expected: { shapes: size, attributes: size },
  };
};
const REAL = {
  "states of the Census Bureau": realCase("cb_2023_us_state_20m", 52),
  "countries of Natural Earth": realCase("ne_110m_admin_0_countries", 177),
  "coastline of Natural Earth": realCase("ne_110m_coastline", 134),
  "places of Natural Earth": realCase("ne_110m_populated_places_simple", 243),
};

// Coordinate systems -----------------------------------------------------------

const UTM_32 =
  'PROJCS["WGS_1984_UTM_Zone_32N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",9.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
const SYSTEMS = {
  /** x of 500 km is the middle of the zone, 9° east, and y of 0 is the equator. */
  "meters to degrees, with only the .prj": {
    ask: async (tool) => {
      const files = { ...numberedSet(1, [pointRecord(500_000, 0)]), prj: utf8(UTM_32) };
      const [{ geometry }] = await tool.degrees(files);
      return geometry.coordinates.map((value) => Math.abs(Math.round(value * 1e6)) / 1e6);
    },
    expected: [9, 0],
  },
};

// Zips -----------------------------------------------------------------------

const small = (id) => ({
  ...shapes(1, [pointRecord(id, id)]),
  dbf: table([["id", "N", 9]], [[String(id).padStart(9)]]),
});
const named = (path, files) =>
  Object.fromEntries(Object.entries(files).map(([e, content]) => [`${path}.${e}`, content]));
const zipCase = (files, expected) => ({
  ask: async (tool) =>
    (await tool.archive(zipSync(files))).map(({ features }) => ids(features).join()).toSorted(),
  expected,
});
const ZIP = {
  "one shapefile": zipCase(named("a", small(1)), ["1"]),
  "several, in folders": zipCase({ ...named("x/a", small(1)), ...named("y/b", small(2)) }, [
    "1",
    "2",
  ]),
  "names in upper case": zipCase(
    Object.fromEntries(Object.entries(named("A", small(1))).map(([p, c]) => [p.toUpperCase(), c])),
    ["1"],
  ),
  "the files that macOS adds": zipCase(
    {
      ...named("a", small(1)),
      "__MACOSX/._a.shp": strToU8("Mac OS X"),
      "__MACOSX/._a.dbf": strToU8("Mac OS X"),
    },
    ["1"],
  ),
};

// Files with errors ------------------------------------------------------------

const points = [1, 2, 3].map((x) => pointRecord(x, x));
const lines = [
  partsRecord(3, [[0, 0, 1, 1]]),
  // States more positions than it has.
  partsRecord(3, [[0, 0, 2, 2]]).map((value, i) => (i === 40 ? 200 : value)),
  partsRecord(3, [[0, 0, 3, 3]]),
];
const xOf = (features) =>
  features.map(({ geometry }) => geometry?.coordinates.flat(3).at(-1) ?? null);
const errorCase = (files, expected) => ({
  ask: async (tool) => xOf(await tool.features(files)),
  expected,
});
const cut = numberedSet(1, points);
const wrongIndex = numberedSet(1, points);
wrongIndex.shx = wrongIndex.shx.map((value, i) => (i === 111 ? 70 : value));
const without = (extension) => ({ ...numberedSet(1, points), [extension]: undefined });

const ERRORS = {
  "no .dbf": errorCase(without("dbf"), [1, 2, 3]),
  "no .shx": errorCase(without("shx"), [1, 2, 3]),
  "a .shx with a wrong offset": errorCase(wrongIndex, [1, 2, 3]),
  "a wrong length in the header": errorCase(
    numberedSet(1, points, { statedBytes: 100 }),
    [1, 2, 3],
  ),
  "the end is missing: the records before it": {
    ask: async (tool) =>
      xOf(await tool.features({ ...cut, shp: cut.shp.slice(0, -10) })).filter((x) => x !== null),
    expected: [1, 2],
  },
  "a damaged record: the others are read": {
    ask: async (tool) => {
      const features = await tool.features(numberedSet(3, lines));
      return features
        .filter(({ properties }) => valueOf(properties.id) !== 2)
        .map(({ geometry, properties }) => [
          valueOf(properties.id),
          geometry?.coordinates.flat(3).at(-1),
        ]);
    },
    expected: [
      [1, 1],
      [3, 3],
    ],
  },
  "a damaged record: somebody is told": {
    ask: async (tool) => {
      if (tool.tells !== undefined) {
        return tool.tells(numberedSet(3, lines));
      }
      await tool.features(numberedSet(3, lines));
      return false;
    },
    expected: true,
    mayRefuse: true,
  },
  "a part without positions": {
    ask: async (tool) =>
      texts(
        await tool.features(numberedSet(3, [partsRecord(3, [[0, 0, 1, 1], [], [2, 2, 3, 3]])])),
      ),
    expected: [
      geometryText({
        type: "MultiLineString",
        coordinates: [
          [
            [0, 0],
            [1, 1],
          ],
          [
            [2, 2],
            [3, 3],
          ],
        ],
      }),
    ],
  },
};

// Only a part ------------------------------------------------------------------

/** Bytes as a stream or as a function that reads a range. `read` is how many were taken. */
function counter() {
  const state = { read: 0 };
  const count = (content) => ({
    range: (offset, length) => {
      const part = content.subarray(offset, offset + length);
      state.read += part.length;
      return part;
    },
    stream() {
      let at = 0;
      return new ReadableStream(
        {
          pull(controller) {
            const part = content.slice(at, at + 4096);
            at += part.length;
            state.read += part.length;
            if (part.length > 0) {
              controller.enqueue(part);
            } else {
              controller.close();
            }
          },
        },
        { highWaterMark: 0 },
      );
    },
  });
  return { state, count };
}
const blocks = Object.fromEntries(
  ["shp", "shx", "sbn"].map((e) => [e, bytes(join(FIXTURES, "sbn", `blockgroups.${e}`))]),
);
blocks.dbf = numbered((blocks.shx.length - 100) / 8);
const view = new DataView(blocks.shp.buffer);
/** The box of record 300, a little smaller, and the records whose boxes touch it. */
const boxes = Array.from({ length: (blocks.shx.length - 100) / 8 }, (_, i) => {
  const at = 2 * new DataView(blocks.shx.buffer).getInt32(100 + 8 * i) + 12;
  return [0, 1, 2, 3].map((j) => view.getFloat64(at + 8 * j, true));
});
const wantedBox = boxes[299];
const inBox = boxes
  .map((box, i) => [box, i + 1])
  .filter(
    ([[w, s, e, n]]) =>
      w <= wantedBox[2] && e >= wantedBox[0] && s <= wantedBox[3] && n >= wantedBox[1],
  )
  .map(([, number]) => number);
const partCase = (ask, expected, share, files = blocks) => ({
  ask: async (tool) => {
    const { state, count } = counter();
    const result = await ask(tool, count);
    return [result, state.read < share * files.shp.length ? "few bytes" : `${state.read} bytes`];
  },
  expected: [expected, "few bytes"],
});
/** 100,000 points, so that a buffer of the usual size is a small part of it. */
const many = numberedSet(
  1,
  Array.from({ length: 100_000 }, (_, i) => pointRecord(i % 180, i % 90)),
);
const PART = {
  "the first shape, before the rest is there": partCase(
    async (tool, count) => Boolean(await tool.first(many, count)),
    true,
    0.5,
    many,
  ),
  "one record by its number": partCase((tool, count) => tool.record(blocks, 300, count), 300, 0.25),
  "the records in a box": partCase((tool, count) => tool.box(blocks, wantedBox, count), inBox, 0.6),
};

// Writing --------------------------------------------------------------------

const feature = (type, coordinates, properties = { id: 1 }) => ({
  type: "Feature",
  properties,
  geometry: { type, coordinates },
});
const collection = (...features) => ({ type: "FeatureCollection", features });
const write = (tool, ...features) => {
  const [{ geometry, hasZ = false }] = features;
  return tool.write(collection(...features), { type: geometry.type, hasZ });
};
const shapesWritten = (size, ...features) => ({
  ask: async (tool) => {
    const [files] = await write(tool, ...features);
    return readStrictly(files).geometries.map((geometry) => geometryText(geometry, size));
  },
  expected: features.map(({ geometry }) => geometryText(geometry, size)),
});
const outer = pairs(turned(big));
const inner = pairs(square(2, 2, 3));
const withHole = feature("Polygon", [outer, inner]);
const two = feature("MultiPolygon", [[outer, inner], [pairs(turned(far))]]);
const bent = feature("LineString", [
  [0, 0],
  [1, 1],
  [2.5, 0.3],
]);
const rowsWritten = (rows, expected, change = (row) => row) => ({
  ask: async (tool) => {
    const [files] = await write(tool, ...rows.map((row, i) => feature("Point", [i, i], row)));
    return readTableStrictly(files).rows.map(change);
  },
  expected,
});
const long = `${"a".repeat(253)}éé`;
const high = (type, coordinates) => ({ ...feature(type, coordinates), hasZ: true });

const WRITE = {
  points: shapesWritten(2, feature("Point", [7.4478, 46.9478]), feature("Point", [-180, -90])),
  lines: shapesWritten(2, bent),
  "several lines in one": shapesWritten(
    2,
    feature("MultiLineString", [
      [
        [0, 0],
        [1, 0],
      ],
      [
        [2, 0],
        [2, 1],
      ],
    ]),
  ),
  "a polygon with a hole": shapesWritten(2, withHole),
  "several polygons in one, one with a hole": shapesWritten(2, two),
  "several points in one": shapesWritten(
    2,
    feature("MultiPoint", [
      [1, 2],
      [3, 4],
    ]),
  ),
  heights: shapesWritten(
    3,
    high("LineString", [
      [0, 0, 5],
      [1, 1, 6.5],
    ]),
  ),
  "a feature without a geometry": {
    ask: async (tool) => {
      const empty = { type: "Feature", properties: { id: 2 }, geometry: null };
      const [files] = await write(
        tool,
        feature("Point", [1, 1]),
        empty,
        feature("Point", [3, 3], { id: 3 }),
      );
      const { rows } = readTableStrictly(files);
      return [readStrictly(files).geometries.map((g) => geometryText(g)), rows.map(({ id }) => id)];
    },
    expected: [
      [
        geometryText({ type: "Point", coordinates: [1, 1] }),
        null,
        geometryText({ type: "Point", coordinates: [3, 3] }),
      ],
      [1, 2, 3],
    ],
  },
  "points and lines together: all are written": {
    ask: async (tool) => {
      const sets = await write(
        tool,
        feature("Point", [1, 1]),
        feature("LineString", [
          [0, 0],
          [2, 2],
        ]),
      );
      return sets
        .flatMap((files) => readStrictly(files).geometries.map((g) => geometryText(g)))
        .toSorted();
    },
    expected: [
      geometryText({
        type: "LineString",
        coordinates: [
          [0, 0],
          [2, 2],
        ],
      }),
      geometryText({ type: "Point", coordinates: [1, 1] }),
    ],
    mayRefuse: true,
  },
  "the length and boxes of the file": {
    ask: async (tool) => {
      const [files] = await write(tool, bent);
      const { isLengthRight, areBoxesRight } = readStrictly(files);
      return { isLengthRight, areBoxesRight };
    },
    expected: { isLengthRight: true, areBoxesRight: true },
  },
  "the .shx": {
    ask: async (tool) => {
      const [files] = await write(tool, bent, bent);
      return readStrictly(files).isIndexRight;
    },
    expected: true,
  },
  "text, numbers and booleans": rowsWritten(
    [
      { s: "Bern", n: -1234.5, b: true },
      { s: "Basel", n: 0.125, b: false },
    ],
    [
      { s: "Bern", n: -1234.5, b: true },
      { s: "Basel", n: 0.125, b: false },
    ],
  ),
  "numbers with many digits": rowsWritten(
    [{ n: 0.1234567890123 }, { n: 123456789012.5 }, { n: 1e-7 }],
    [0.1234567890123, 123456789012.5, 1e-7],
    ({ n }) => n,
  ),
  "text of any language": rowsWritten([{ s: "Zürich 東京" }], [{ s: "Zürich 東京" }]),
  "values that are null": rowsWritten(
    [
      { s: null, n: 1 },
      { s: "a", n: null },
    ],
    [
      { s: null, n: 1 },
      { s: "a", n: null },
    ],
  ),
  "text of more than 254 bytes is cut between characters": rowsWritten(
    [{ s: long }],
    [true],
    ({ s }) => long.startsWith(s) && s.length >= 253,
  ),
  "long names stay different": {
    ask: async (tool) => {
      const [files] = await write(
        tool,
        feature("Point", [1, 1], { population_2025: 1, population_2026: 2 }),
      );
      const { fields, rows } = readTableStrictly(files);
      return [new Set(fields.map(({ name }) => name)).size, Object.values(rows[0])];
    },
    expected: [2, [1, 2]],
  },
};

export const CASES = {
  shapes: SHAPES,
  rings: RINGS,
  tables: TABLES,
  text: TEXT,
  "real files": REAL,
  systems: SYSTEMS,
  zips: ZIP,
  errors: ERRORS,
  "a part": PART,
  writing: WRITE,
};
