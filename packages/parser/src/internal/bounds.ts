import type { Box } from "../types.js";
import { typeOfCode } from "./shape-types.js";

/** How many bytes of a record are needed for {@link boundsOf}, with its header. */
export const BOUNDS_BYTES = 44;

/** Whether two boxes have a position in common. Never with a box that is not a number. */
export function touches(a: Box, b: Box): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/** The box of a record, from its first bytes. Nothing for one without a shape. */
export function boundsOf(record: DataView): Box | undefined {
  if (record.byteLength < 28) {
    return undefined;
  }
  const at = (offset: number): number => record.getFloat64(offset, true);
  const type = typeOfCode(record.getInt32(8, true))?.type;
  if (type === "point") {
    return [at(12), at(20), at(12), at(20)];
  }
  return type === undefined || type === null || record.byteLength < BOUNDS_BYTES
    ? undefined
    : [at(12), at(20), at(28), at(36)];
}
