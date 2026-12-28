import type { Reporter } from "./reporter.js";

/** The most bytes of a file. Many programs count them with 32 bits and a sign. */
const MAX_BYTES = 2 ** 31 - 1;

/** Fails when a file would be too large to be read by others. */
export function checkSize(bytes: number, { fail }: Reporter): void {
  if (bytes > MAX_BYTES) {
    fail("tooLarge", `The file would have ${bytes} bytes, and ${MAX_BYTES} are the most`);
  }
}
