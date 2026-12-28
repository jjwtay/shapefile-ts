// The build has neither the DOM nor the Node types. `TextDecoder` is in every
// browser, worker and runtime.
declare const TextDecoder: new (
  label: string,
  options?: { readonly fatal: boolean },
) => PlatformDecoder;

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
