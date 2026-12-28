// The build has neither the DOM nor the Node types. `TextDecoder` is in every
// browser, worker and runtime.
declare const TextDecoder: new (
  label: string,
  options?: { readonly fatal: boolean },
) => PlatformDecoder;

declare const TextEncoder: new () => { encode(text: string): Uint8Array };

const ENCODER = new TextEncoder();
/** The longest text that is not given to the encoder at once. */
const SHORT = 64;

/** The bytes of text in UTF-8. */
export function encodeText(text: string): Uint8Array {
  if (text.length > SHORT) {
    return ENCODER.encode(text);
  }
  // Most values are short and ASCII, and a call of the encoder for each is slow.
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 127) {
      return ENCODER.encode(text);
    }
    bytes[i] = code;
  }
  return bytes;
}

/** A `TextDecoder`. */
export interface PlatformDecoder {
  /** Its name in lower case, which can be another one than it was made with. */
  readonly encoding: string;
  decode(bytes: Uint8Array): string;
}

/** A `TextDecoder` for this encoding, if the platform has it. */
export function platformDecoder(label: string): PlatformDecoder | undefined {
  try {
    return new TextDecoder(label);
  } catch {
    return undefined;
  }
}

/** The text of a small file, in UTF-8 or else in Windows-1252, without what is around it. */
export function decodeText(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replaceAll("\0", "").trim();
}
