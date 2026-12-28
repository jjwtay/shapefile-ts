import type { Reporter } from "./reporter.js";

/** The parts that have positions. */
export interface Parts {
  /** The index of the first position of each. */
  readonly starts: Uint32Array;
  /** Where each was among all parts of the record. */
  readonly kept: readonly number[];
}

/** Reads and checks where the parts of a record begin. Those without positions are left out. */
export function readParts(
  view: DataView,
  at: number,
  partCount: number,
  pointCount: number,
  { report, fail }: Reporter,
): Parts {
  const kept: number[] = [];
  const starts: number[] = [];
  let start = partCount > 0 ? view.getInt32(at, true) : 0;
  if (start !== 0) {
    return fail("invalidRecord", `the first part begins at position ${start} and not 0`);
  }
  for (let part = 0; part < partCount; part += 1) {
    const end = part + 1 < partCount ? view.getInt32(at + 4 * (part + 1), true) : pointCount;
    if (end < start || end > pointCount) {
      return fail("invalidRecord", `part ${part} goes from position ${start} to ${end}`);
    }
    if (end > start) {
      kept.push(part);
      starts.push(start);
    }
    start = end;
  }
  if (kept.length < partCount && kept.length > 0) {
    report("emptyPart", `${partCount - kept.length} of ${partCount} parts have no positions`);
  }
  return { starts: Uint32Array.from(starts), kept };
}
