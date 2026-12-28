import * as dbfEntry from "@shapefile-ts/parser/dbf";
import { expect, it } from "vitest";

import { readDbf, ShapefileError } from "../src/index.js";

it("has an entry point for tables alone", () => {
  expect({ ...dbfEntry }).toEqual({ readDbf, ShapefileError });
});
