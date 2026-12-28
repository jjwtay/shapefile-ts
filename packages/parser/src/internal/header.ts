import type { Box, Range, ShpHeader } from "../types.js";
import type { Reporter } from "./reporter.js";
import { typeOfCode } from "./shape-types.js";

/** How long the header is, in bytes. */
export const HEADER_BYTES = 100;

const FILE_CODE = 9994;
const VERSION = 1000;

/** The header, and the length of the file that it states, in bytes. */
export interface ReadHeader {
  readonly header: ShpHeader;
  readonly statedBytes: number;
}

/** Four doubles in the order of a box. */
export function readBox(view: DataView, at: number): Box {
  return [
    view.getFloat64(at, true),
    view.getFloat64(at + 8, true),
    view.getFloat64(at + 16, true),
    view.getFloat64(at + 24, true),
  ];
}

function readRange(view: DataView, at: number): Range {
  return [view.getFloat64(at, true), view.getFloat64(at + 8, true)];
}

/** Reads the first 100 bytes. */
export function readHeader(view: DataView, { report, fail }: Reporter): ReadHeader {
  if (view.byteLength < HEADER_BYTES) {
    return fail("notShapefile", `A .shp has at least ${HEADER_BYTES} bytes`);
  }
  if (view.getInt32(0) !== FILE_CODE) {
    return fail("notShapefile", `A .shp begins with the number ${FILE_CODE}`);
  }
  const code = view.getInt32(32, true);
  const known = typeOfCode(code);
  if (known === undefined) {
    return fail("notShapefile", `There is no shape type ${code}`);
  }
  const version = view.getInt32(28, true);
  if (version !== VERSION) {
    report("wrongVersion", `The header has the version ${version} and not ${VERSION}`);
  }
  return {
    header: {
      code,
      type: known.type,
      box: readBox(view, 36),
      ...(known.hasZ && { zRange: readRange(view, 68) }),
      ...(known.hasM && { mRange: readRange(view, 84) }),
    },
    statedBytes: view.getInt32(24) * 2,
  };
}
