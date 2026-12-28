import type { WritableZipAdapter } from "@shapefile-ts/parser";
import {
  describeRealFiles,
  describeZipAdapter,
  describeZipStreams,
  describeZipWriter,
} from "@shapefile-ts/zip-adapter-testing";
import { expectTypeOf, it } from "vitest";

import { fflateAdapter } from "../src/index.js";

describeZipAdapter("fflateAdapter", fflateAdapter);
describeRealFiles("fflateAdapter", fflateAdapter);
describeZipStreams("fflateAdapter", fflateAdapter);
describeZipWriter("fflateAdapter", fflateAdapter);

it("fflateAdapter is a ZipAdapter that can write", () => {
  expectTypeOf(fflateAdapter).toEqualTypeOf<WritableZipAdapter>();
});
