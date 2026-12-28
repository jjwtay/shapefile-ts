import * as dbfEntry from "@shapefile-ts/parser/dbf";
import { expect, it } from "vitest";

import { readDbf, ShapefileError, writeDbf } from "../src/index.js";

it("has an entry point for tables alone", () => {
  expect({ ...dbfEntry }).toEqual({ readDbf, ShapefileError, writeDbf });
});
