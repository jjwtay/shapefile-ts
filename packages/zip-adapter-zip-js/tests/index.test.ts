import type { WritableZipAdapter } from "@shapefile-ts/parser";
import {
  describeRealFiles,
  describeZipAdapter,
  describeZipStreams,
  describeZipWriter,
} from "@shapefile-ts/zip-adapter-testing";
import { expectTypeOf, it } from "vitest";

import { zipJsAdapter } from "../src/index.js";

describeZipAdapter("zipJsAdapter", zipJsAdapter);
describeRealFiles("zipJsAdapter", zipJsAdapter);
describeZipStreams("zipJsAdapter", zipJsAdapter);
describeZipWriter("zipJsAdapter", zipJsAdapter);

it("zipJsAdapter is a ZipAdapter that can write", () => {
  expectTypeOf(zipJsAdapter).toEqualTypeOf<WritableZipAdapter>();
});
