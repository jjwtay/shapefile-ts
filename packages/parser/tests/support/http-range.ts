import type { ReadRange } from "../../src/index.js";

/** Reads a file from a server that answers range requests. The guide has the same code. */
export function httpRange(url: string | URL): ReadRange {
  return async (offset, length, signal) => {
    const headers = { Range: `bytes=${offset}-${offset + length - 1}` };
    const response = await fetch(url, { headers, signal });
    if (response.status === 416) {
      return new Uint8Array(0); // after the end of the file
    }
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`${response.url} answered ${response.status}, and not with a range`);
    }
    return response.arrayBuffer();
  };
}
