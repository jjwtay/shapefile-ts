import type { ReadDbfOptions } from "../dbf-types.js";
import { type DbfLayout, endOfText } from "./dbf-header.js";
import { bytesOf } from "./bytes.js";
import { type Decoder, decoderOf } from "./decoder.js";
import { encodingOfLanguage, encodingOfName } from "./encoding-names.js";
import { attempt, type Reporter } from "./reporter.js";
import { decodeText } from "./text.js";
import { utf8End } from "./utf8.js";

const UTF8 = "utf-8";
const FALLBACK = "windows-1252";

function need(name: string): Decoder {
  const decoder = decoderOf(name);
  if (decoder === undefined) {
    throw new Error(`This platform cannot read ${name}`);
  }
  return decoder;
}

/**
 * Where all text of the file is: the names of the fields, and the values of type `C`.
 * `limit` is where the room for it ends.
 */
function* textsOf(
  bytes: Uint8Array,
  { fieldsAt, headerBytes, rowBytes }: DbfLayout,
  rowCount: number,
): Generator<readonly [start: number, end: number, limit: number]> {
  const columns: (readonly [offset: number, width: number])[] = [];
  let offset = 1;
  for (const at of fieldsAt) {
    yield [at, endOfText(bytes, at, at + 11), at + 11];
    const width = bytes[at + 16] ?? 0;
    if (bytes[at + 11] === 0x43) {
      columns.push([offset, width]);
    }
    offset += width;
  }
  for (let row = 0; row < rowCount; row += 1) {
    for (const [start, width] of columns) {
      const at = headerBytes + row * rowBytes + start;
      yield [at, endOfText(bytes, at, at + width), at + width];
    }
  }
}

/** Whether there is text that is not ASCII, and whether all of it can be UTF-8. */
function lookAtText(
  bytes: Uint8Array,
  layout: DbfLayout,
  rowCount: number,
): { readonly isAscii: boolean; readonly isUtf8: boolean } {
  let isAscii = true;
  for (const [start, end, limit] of textsOf(bytes, layout, rowCount)) {
    for (let at = start; at < end; at += 1) {
      if ((bytes[at] ?? 0) >= 0x80) {
        isAscii = false;
        // Text can only be cut within a character where it fills its room.
        const whole = utf8End(bytes, at, end);
        if (whole === -1 || (whole < end && end < limit)) {
          return { isAscii, isUtf8: false };
        }
        break;
      }
    }
  }
  return { isAscii, isUtf8: true };
}

/** The decoder that the options or the files name. */
function namedDecoder(
  { encoding, cpg }: ReadDbfOptions,
  language: number,
  { fail }: Reporter,
): Decoder | undefined {
  const written = cpg === undefined || typeof cpg === "string" ? cpg : decodeText(bytesOf(cpg));
  const name = encoding ?? (written?.trim() === "" ? undefined : written);
  if (name === undefined) {
    const ofLanguage = encodingOfLanguage(language);
    return ofLanguage === undefined ? undefined : decoderOf(ofLanguage);
  }
  return decoderOf(encodingOfName(name)) ?? fail("unknownEncoding", `There is no encoding ${name}`);
}

/** Finds the encoding of the text. */
export function chooseDecoder(
  bytes: Uint8Array,
  layout: DbfLayout,
  rowCount: number,
  options: ReadDbfOptions,
  to: Reporter,
): Decoder {
  const named = attempt(options, () => namedDecoder(options, layout.language, to));
  if (named !== undefined) {
    return named;
  }
  const { isAscii, isUtf8 } = lookAtText(bytes, layout, rowCount);
  const name = isUtf8 ? UTF8 : FALLBACK;
  if (!isAscii) {
    to.report("guessedEncoding", `Nothing says which encoding the text has. It is read as ${name}`);
  }
  return need(name);
}
