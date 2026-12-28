import { describe, expect, it } from "vitest";

import { type ArcgisMetadata, fieldNames } from "../src/index.js";

type Field = readonly [name: string, alias?: string, type?: string];

const metadataOf = (...fields: readonly Field[]): ArcgisMetadata => ({
  eainfo: {
    detailed: [
      {
        attr: fields.map(([name, alias, type = "String"]) => ({
          attrlabl: { value: name },
          attrtype: { value: type },
          ...(alias !== undefined && { attalias: { value: alias } }),
        })),
      },
    ],
  },
});

describe("fieldNames", () => {
  it("gives the whole names and the aliases", () => {
    const metadata = metadataOf(
      ["FID", "FID", "OID"],
      ["Shape", "Shape", "Geometry"],
      ["NAME", "Name of the city"],
      ["population_2020", "population_2020"],
      ["population_2021"],
    );
    expect(fieldNames(metadata, ["NAME", "population", "populati_1"])).toEqual([
      { name: "NAME", alias: "Name of the city" },
      { name: "population_2020" },
      { name: "population_2021" },
    ]);
  });

  it.each<[string, readonly Field[], readonly string[]]>([
    ["another short name", [["NAME"]], ["Name"]],
    ["another start of a long name", [["population_2020"]], ["households"]],
    ["more fields", [["A"], ["B"]], ["A"]],
    ["fewer fields", [["A"]], ["A", "B"]],
    ["no fields", [], []],
  ])("gives none for %s", (_, fields, inTable) => {
    expect(fieldNames(metadataOf(...fields), inTable)).toBeUndefined();
  });

  it("gives none without a list of fields", () => {
    expect(fieldNames({}, ["A"])).toBeUndefined();
  });

  it("counts bytes and not letters", () => {
    // Ten bytes in UTF-8, so the name in the table can be a cut one.
    expect(fieldNames(metadataOf(["äöüäö"]), ["äöüä"])).toEqual([{ name: "äöüäö" }]);
    expect(fieldNames(metadataOf(["äöüä"]), ["äöü"])).toBeUndefined();
  });
});
