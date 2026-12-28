import type { WritableZipAdapter } from "@shapefile-ts/parser";
import {
  describeZipAdapter,
  describeZipStreams,
  describeZipWriter,
} from "@shapefile-ts/zip-adapter-testing";
import { expectTypeOf, it } from "vitest";

import { jszipAdapter } from "../src/index.js";

describeZipAdapter("jszipAdapter", jszipAdapter);
describeZipStreams("jszipAdapter", jszipAdapter);
describeZipWriter("jszipAdapter", jszipAdapter);

it("jszipAdapter is a ZipAdapter that can write", () => {
  expectTypeOf(jszipAdapter).toEqualTypeOf<WritableZipAdapter>();
});
