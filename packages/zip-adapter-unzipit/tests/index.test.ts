import type { ZipAdapter } from "@shapefile-ts/parser";
import {
  describeRealFiles,
  describeZipAdapter,
  describeZipStreams,
} from "@shapefile-ts/zip-adapter-testing";
import { expect, expectTypeOf, it } from "vitest";

import { unzipitAdapter } from "../src/index.js";

describeZipAdapter("unzipitAdapter", unzipitAdapter);
describeRealFiles("unzipitAdapter", unzipitAdapter);
describeZipStreams("unzipitAdapter", unzipitAdapter);

it("unzipitAdapter is a ZipAdapter", () => {
  expectTypeOf(unzipitAdapter).toEqualTypeOf<ZipAdapter>();
});

it("unzipitAdapter cannot write archives, as unzipit cannot", () => {
  expect(unzipitAdapter.write).toBeUndefined();
});
