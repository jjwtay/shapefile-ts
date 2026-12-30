import type { ReadDbfOptions } from "../dbf-types.js";
import { type DbfLayout, endOfText } from "./dbf-header.js";
import { bytesOf } from "./bytes.js";
import { type Decoder, decoderOf } from "./decoder.js";
import { encodingOfLanguage, encodingOfName } from "./encoding-names.js";
import { guessAlphabet } from "./guess-alphabet.js";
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

/** Whether text can be UTF-8. It can only be cut within a character where it fills its room. */
function isUtf8Text(bytes: Uint8Array, start: number, end: number, limit: number): boolean {
  const whole = utf8End(bytes, start, end);
  return whole === end || (whole !== -1 && end === limit);
}

/** Whether there is text that is not ASCII, and whether all of it can be UTF-8. */
function lookAtText(
  bytes: Uint8Array,
  layout: DbfLayout,
  rowCount: number,
  memos: Iterable<Uint8Array>,
): { readonly isAscii: boolean; readonly isUtf8: boolean } {
  let isAscii = true;
  /** Whether text can be UTF-8. */
  const look = (text: Uint8Array, start: number, end: number, limit: number): boolean => {
    for (let at = start; at < end; at += 1) {
      if ((text[at] ?? 0) >= 0x80) {
        isAscii = false;
        return isUtf8Text(text, at, end, limit);
      }
    }
    return true;
  };
  for (const [start, end, limit] of textsOf(bytes, layout, rowCount)) {
    if (!look(bytes, start, end, limit)) {
      return { isAscii, isUtf8: false };
    }
  }
  for (const memo of memos) {
    if (!look(memo, 0, memo.length, memo.length)) {
      return { isAscii, isUtf8: false };
    }
  }
  return { isAscii, isUtf8: true };
}

/** All text of the file. */
function* allText(
  bytes: Uint8Array,
  layout: DbfLayout,
  rowCount: number,
  memos: Iterable<Uint8Array>,
): Generator<Uint8Array> {
  for (const [start, end] of textsOf(bytes, layout, rowCount)) {
    yield bytes.subarray(start, end);
  }
  yield* memos;
}

/** Tells that the encoding of all text is a guess. */
function reportGuess({ report }: Reporter, name: string): void {
  report("guessedEncoding", `Nothing says which encoding the text has. It is read as ${name}`);
}

/** The decoder that the options or the files name. */
export function namedDecoder(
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

/**
 * A decoder that decides for each value, for when not all of the text is there to
 * look at. `onGuess` is called the first time that it has to.
 */
export function guessingDecoder(onGuess: () => void): Decoder {
  const [utf8, fallback] = [need(UTF8), need(FALLBACK)];
  let hasGuessed = false;
  return {
    encoding: UTF8,
    decode: (bytes, start, end, limit = end) => {
      if (!hasGuessed && bytes.subarray(start, end).some((byte) => byte >= 0x80)) {
        hasGuessed = true;
        onGuess();
      }
      return (isUtf8Text(bytes, start, end, limit) ? utf8 : fallback).decode(bytes, start, end);
    },
  };
}

/**
 * The decoder for a file of which only the start is there, when the names of the fields
 * and the rows in it are clearly Cyrillic or Greek. Nothing when they are not.
 */
export function alphabetDecoder(
  start: Uint8Array,
  layout: DbfLayout,
  to: Reporter,
): Decoder | undefined {
  const present = Math.floor((start.length - layout.headerBytes) / layout.rowBytes);
  const rowCount = Math.min(layout.rowCount, present);
  if (lookAtText(start, layout, rowCount, []).isUtf8) {
    return undefined;
  }
  const name = guessAlphabet(allText(start, layout, rowCount, []));
  if (name === undefined) {
    return undefined;
  }
  reportGuess(to, name);
  return need(name);
}

/** Finds the encoding of the text. `memos` gives those of the table. */
export function chooseDecoder(
  bytes: Uint8Array,
  layout: DbfLayout,
  rowCount: number,
  options: ReadDbfOptions,
  memos: () => Iterable<Uint8Array>,
  to: Reporter,
): Decoder {
  const named = attempt(options, () => namedDecoder(options, layout.language, to));
  if (named !== undefined) {
    return named;
  }
  const { isAscii, isUtf8 } = lookAtText(bytes, layout, rowCount, memos());
  const name = isUtf8
    ? UTF8
    : (guessAlphabet(allText(bytes, layout, rowCount, memos())) ?? FALLBACK);
  if (!isAscii) {
    reportGuess(to, name);
  }
  return need(name);
}
