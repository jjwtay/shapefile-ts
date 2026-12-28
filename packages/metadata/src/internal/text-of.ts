import type { MetadataInput } from "../types.js";

// The build has neither the DOM nor the Node types. `TextDecoder` is in every
// browser, worker and server that this library is for.
declare const TextDecoder: new (label?: string) => { decode(bytes: Uint8Array): string };

/** The declaration can only have ASCII, so it can be read before the encoding is known. */
function declaredEncoding(bytes: Uint8Array): string | undefined {
  const start = String.fromCharCode(...bytes.subarray(0, 200));
  return /^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)["']/.exec(start)?.[1];
}

function encodingOf(bytes: Uint8Array): string {
  const [first, second] = bytes;
  if (first === 0xff && second === 0xfe) {
    return "utf-16le";
  }
  if (first === 0xfe && second === 0xff) {
    return "utf-16be";
  }
  if (first === 0xef && second === 0xbb) {
    return "utf-8";
  }
  return declaredEncoding(bytes) ?? "utf-8";
}

/** The text of a document, read with the encoding that it says it has. */
export function textOf(input: MetadataInput): string {
  if (typeof input !== "string") {
    return new TextDecoder(encodingOf(input)).decode(input);
  }
  return input.startsWith("\uFEFF") ? input.slice(1) : input;
}
