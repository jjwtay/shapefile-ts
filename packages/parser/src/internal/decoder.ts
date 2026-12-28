import { CODE_PAGES } from "./code-pages.js";
import { platformDecoder } from "./text.js";
import { utf8End } from "./utf8.js";

/** Reads text in one encoding. */
export interface Decoder {
  readonly encoding: string;
  /** The text of the bytes from `start` to `end`. `limit` is where the room for it ends. */
  readonly decode: (bytes: Uint8Array, start: number, end: number, limit?: number) => string;
}

/** The text up to the first byte that is not ASCII, and where that is. */
function decodeAscii(bytes: Uint8Array, start: number, end: number): readonly [string, number] {
  let text = "";
  let at = start;
  for (; at < end; at += 1) {
    const byte = bytes[at] ?? 0;
    if (byte >= 0x80) {
      break;
    }
    text += String.fromCharCode(byte);
  }
  return [text, at];
}

/** A decoder that only calls `decodeRest` where the text is not ASCII, since most of it is. */
function decoder(encoding: string, decodeRest: Decoder["decode"]): Decoder {
  return {
    encoding,
    decode: (bytes, start, end) => {
      const [text, at] = decodeAscii(bytes, start, end);
      return at === end ? text : text + decodeRest(bytes, at, end);
    },
  };
}

/** The decoder for an encoding, if there is one. */
export function decoderOf(name: string): Decoder | undefined {
  const page = CODE_PAGES.get(name);
  if (page !== undefined) {
    return decoder(name, (bytes, start, end) =>
      Array.from(bytes.subarray(start, end), (byte) =>
        byte < 0x80 ? String.fromCharCode(byte) : page.charAt(byte - 0x80),
      ).join(""),
    );
  }
  const platform = platformDecoder(name);
  if (platform === undefined || platform.encoding.startsWith("utf-16")) {
    return undefined;
  }
  const isUtf8 = platform.encoding === "utf-8";
  return decoder(platform.encoding, (bytes, start, end) => {
    const whole = isUtf8 ? utf8End(bytes, start, end) : end;
    return platform.decode(bytes.subarray(start, whole === -1 ? end : whole));
  });
}
