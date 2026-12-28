import type { BlobSource, RangeSource, Signal } from "../open-types.js";
import { bytesOf } from "./bytes.js";

/** Reads a part of a file. There are fewer bytes than `length` only where the file ends. */
export type Read = (offset: number, length: number, signal: Signal | null) => Promise<Uint8Array>;

function isBlob(source: Exclude<RangeSource, (...args: never) => unknown>): source is BlobSource {
  return "size" in source && "slice" in source;
}

function ofBytes(bytes: Uint8Array): Read {
  return async (offset, length) => bytes.subarray(offset, offset + length);
}

/** Throws the reason of a signal that has stopped. */
export function checkSignal(signal: Signal | null): void {
  if (signal?.aborted === true) {
    throw "reason" in signal ? signal.reason : new Error("Aborted");
  }
}

/** How a source is read. */
function readerOf(source: RangeSource): Read {
  if (typeof source === "function") {
    return async (offset, length, signal) => {
      const bytes = bytesOf(await source(offset, length, signal));
      if (bytes.length > length) {
        throw new RangeError(
          `The function gave ${bytes.length} bytes, and ${length} were asked for. Does the server answer range requests?`,
        );
      }
      return bytes;
    };
  }
  if (isBlob(source)) {
    return async (offset, length) =>
      new Uint8Array(await source.slice(offset, offset + length).arrayBuffer());
  }
  return ofBytes(bytesOf(source));
}

/** Reads parts of a source, until the signal stops it. */
export function rangeOf(source: RangeSource): Read {
  const read = readerOf(source);
  return async (offset, length, signal) => {
    checkSignal(signal);
    const bytes = await read(offset, length, signal);
    checkSignal(signal);
    return bytes;
  };
}
