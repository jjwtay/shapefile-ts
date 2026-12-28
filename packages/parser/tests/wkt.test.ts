import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { formatWkt, parseWkt, readCrs, type WktNode, wktOfEpsg } from "../src/index.js";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
/** Codes of EPSG with the WKT that GDAL writes for ArcGIS. */
const KNOWN = JSON.parse(fixture("crs.json")) as readonly (readonly [number, string])[];
/** WKT of GDAL and WKT 2 for 4326, 32632, 2056, and a system with heights. */
const OTHER = fixture("crs-other.txt").trim().split("\n");

const NAD83 =
  'GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983",SPHEROID["GRS_1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]';
const HEIGHTS =
  'VERTCS["NAVD_1988",VDATUM["North_American_Vertical_Datum_1988"],PARAMETER["Vertical_Shift",0.0],PARAMETER["Direction",1.0],UNIT["Meter",1.0]]';

const isParameter = (value: unknown) =>
  typeof value === "object" && value !== null && (value as WktNode).keyword === "PARAMETER";

describe("parseWkt", () => {
  it("gives a tree", () => {
    expect(parseWkt('GEOGCS["a ""b""", UNIT ["Degree", -1.5e-2], AXIS["x", EAST]]')).toEqual([
      {
        keyword: "GEOGCS",
        values: [
          'a "b"',
          { keyword: "UNIT", values: ["Degree", -0.015] },
          { keyword: "AXIS", values: ["x", { keyword: "EAST", values: [] }] },
        ],
      },
    ]);
  });

  it("reads round brackets, and a system of heights beside the other", () => {
    expect(parseWkt('UNIT("m",1)')).toEqual(parseWkt('UNIT["m",1]'));
    expect(parseWkt(`${NAD83},${HEIGHTS}`).map(({ keyword }) => keyword)).toEqual([
      "GEOGCS",
      "VERTCS",
    ]);
  });

  it.each([
    "",
    "  ",
    "GEOGCS",
    "A[",
    'A["x',
    'A["x"',
    'A["x"]]',
    "A[1,]",
    "A[,1]",
    "A[1 2]",
    '"x"',
    "A[1]B[2]",
    "A[1)",
    "EPSG:4326",
    "A[1.2.3]",
  ])("does not take what is no WKT: %s", (text) => {
    expect(() => parseWkt(text)).toThrow(
      expect.objectContaining({ reason: "wrongFormat", file: "prj" }),
    );
  });

  it("does not go down without end", () => {
    expect(() => parseWkt("A[".repeat(100_000))).toThrow(
      expect.objectContaining({ reason: "wrongFormat" }),
    );
  });
});

describe("formatWkt", () => {
  it.each([...KNOWN.slice(0, 40).map(([, text]) => text), `${NAD83},${HEIGHTS}`, ...OTHER])(
    "writes the same again: %s",
    (text) => {
      const tree = parseWkt(text);
      expect(parseWkt(formatWkt(tree))).toEqual(tree);
    },
  );

  it("writes numbers as ArcGIS does, and codes without a point", () => {
    const text = 'GEOGCS["a ""b""",UNIT["Degree",1.0],AXIS["x",EAST],ID["EPSG",4326]]';
    expect(formatWkt(parseWkt(text))).toBe(text);
  });
});

describe("the systems that are known", () => {
  it.each(KNOWN)("%i", (epsg, text) => {
    expect(wktOfEpsg(epsg)).toBe(text);
    expect(readCrs(text)).toMatchObject({ epsg, isDegrees: text.startsWith("GEOGCS") });
  });

  it("are all of those in the list, and no others", () => {
    expect(wktOfEpsg(32661)).toBeUndefined();
    expect(wktOfEpsg(26924)).toBeUndefined();
    expect(wktOfEpsg(0)).toBeUndefined();
  });

  it("are known when the file has more or fewer digits, or the parameters in another order", () => {
    expect(readCrs(NAD83).epsg).toBe(4269);
    const [first] = parseWkt(wktOfEpsg(2154) ?? "");
    const values = first?.values.toReversed() ?? [];
    const [name, ...rest] = [values.pop(), ...values.toReversed()];
    const sorted = [
      ...rest.filter((value) => !isParameter(value)).slice(0, 2),
      ...rest.filter(isParameter).toReversed(),
      ...rest.filter((value) => !isParameter(value)).slice(2),
    ];
    const node = {
      keyword: "PROJCS",
      values: [name ?? "", ...sorted.filter((v) => v !== undefined)],
    };
    expect(formatWkt(node)).not.toBe(wktOfEpsg(2154));
    expect(readCrs(formatWkt(node)).epsg).toBe(2154);
  });

  it("are not guessed: any other number or name is another system", () => {
    const text = wktOfEpsg(32632) ?? "";
    const places = [...text.matchAll(/-?\d+\.\d+|"[^"]+"/g)];
    expect(places.length).toBeGreaterThan(20);
    for (const { index, 0: found } of places) {
      const other = found.startsWith('"') ? '"x"' : String(Number(found) * 1.001 + 0.001);
      const changed = text.slice(0, index) + other + text.slice(index + found.length);
      expect(readCrs(changed).epsg, changed).toBeUndefined();
    }
    expect(
      readCrs(text.replace('UNIT["Meter"', 'EXTENSION["PROJ4","x"],UNIT["Meter"')).epsg,
    ).toBeUndefined();
  });
});

describe("readCrs", () => {
  it("tells the name, the kind and the unit", () => {
    expect(readCrs(NAD83)).toEqual({
      name: "GCS_North_American_1983",
      kind: "geographic",
      isDegrees: true,
      unit: { name: "Degree", factor: 0.017453292519943295 },
      epsg: 4269,
    });
    const feet = NAD83.replace(/^/, 'PROJCS["NAD_1983_StatePlane_X",').concat(
      ',PROJECTION["Lambert_Conformal_Conic"],UNIT["Foot_US",0.3048006096012192]]',
    );
    expect(readCrs(feet)).toEqual({
      name: "NAD_1983_StatePlane_X",
      kind: "projected",
      isDegrees: false,
      unit: { name: "Foot_US", factor: 0.3048006096012192 },
    });
  });

  it("takes the code that the file has, of GDAL and in WKT 2", () => {
    expect(OTHER.map((text) => readCrs(text).epsg)).toEqual([
      4326,
      32632,
      2056,
      25832,
      // The last one has no code of its own for the part without the heights.
      4326,
      32632,
      2056,
      undefined,
    ]);
    expect(OTHER.map((text) => readCrs(text).isDegrees)).toEqual(
      [4326, 32632, 2056, 25832, 4326, 32632, 2056, 25832].map((epsg) => epsg === 4326),
    );
    expect(OTHER.map((text) => readCrs(text).unit?.name)).toEqual([
      "degree",
      "metre",
      "metre",
      "metre",
      "degree",
      "metre",
      "metre",
      "metre",
    ]);
  });

  it("tells the system of heights", () => {
    expect(readCrs(`${NAD83},${HEIGHTS}`)).toMatchObject({ epsg: 4269, vertical: "NAVD_1988" });
    expect(readCrs(OTHER[3] ?? "")).toMatchObject({ kind: "projected", vertical: "DHHN92 height" });
    expect(readCrs(NAD83)).not.toHaveProperty("vertical");
  });

  it("does not take the code of a part for that of the whole", () => {
    const text =
      'PROJCS["mine",GEOGCS["WGS 84",UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]],UNIT["m",1]]';
    expect(readCrs(text)).not.toHaveProperty("epsg");
    expect(readCrs(text.replace(/\]$/, ',AUTHORITY["ESRI","102100"]]'))).not.toHaveProperty("epsg");
  });

  it("knows systems of other kinds only by their name", () => {
    expect(readCrs('LOCAL_CS["site",UNIT["m",1]]')).toEqual({
      name: "site",
      kind: "other",
      isDegrees: false,
      unit: { name: "m", factor: 1 },
    });
  });
});
