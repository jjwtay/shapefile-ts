import type { AttributeOptions, AttributeValue } from "../dbf-types.js";
import { viewOf } from "./bytes.js";
import { dayOf, isDay } from "./dates.js";
import { endOfText, type PlacedBit, type PlacedField } from "./dbf-header.js";
import type { Decoder } from "./decoder.js";
import { foxproReader } from "./foxpro-value.js";
import type { FindMemo } from "./memo.js";
import { attempt, type Reporter } from "./reporter.js";

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const DATE = /^(\d{4})(\d{2})(\d{2})$/;
const INTEGER = /^[+-]?\d+$/;
/** More digits than this can make an integer that a `number` would change. */
const EXACT_DIGITS = 15;

/** Reads the value of a field from the row at `rowAt`. */
export type ReadValue = (bytes: Uint8Array, rowAt: number, to: Reporter) => AttributeValue;

/** The ASCII text of a value without the space around it. */
function plainText(bytes: Uint8Array, start: number, end: number): string {
  let text = "";
  for (let at = start; at < end; at += 1) {
    text += String.fromCharCode(bytes[at] ?? 0);
  }
  return text.trim();
}

function invalid({ name }: PlacedField, text: string, what: string, to: Reporter): null {
  to.report("invalidValue", `${name} is ${JSON.stringify(text)}, which is no ${what}`);
  return null;
}

function numberOf(
  field: PlacedField,
  text: string,
  options: AttributeOptions,
  to: Reporter,
): AttributeValue {
  // Asterisks are written for a number that is too long for its field.
  if (text === "" || /^\*+$/.test(text)) {
    return null;
  }
  if (!NUMBER.test(text)) {
    return invalid(field, text, "number", to);
  }
  const { inexactIntegers = "error" } = options;
  if (field.width > EXACT_DIGITS && field.decimals === 0 && INTEGER.test(text)) {
    if (inexactIntegers === "bigint") {
      return BigInt(text.replace("+", ""));
    }
    if (inexactIntegers === "text") {
      return text;
    }
    if (inexactIntegers === "error" && !Number.isSafeInteger(Number(text))) {
      return (
        attempt(options, () =>
          to.fail("inexactInteger", `${field.name} is ${text}, which a number would change`),
        ) ?? null
      );
    }
  }
  return Number(text);
}

function dateOf(field: PlacedField, text: string, to: Reporter): string | null {
  if (/^0*$/.test(text)) {
    return null;
  }
  const [, year, month, day] = DATE.exec(text) ?? [];
  if (year !== undefined && isDay(Number(year), Number(month), Number(day))) {
    return `${year}-${month}-${day}`;
  }
  // Some programs write month/day/year, in a wider field.
  const date = text.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$1-$2");
  return dayOf(date) === undefined ? invalid(field, text, "date", to) : date;
}

function booleanOf(field: PlacedField, text: string, to: Reporter): boolean | null {
  if (text === "" || text === "?") {
    return null;
  }
  if (/^[ty]$/i.test(text)) {
    return true;
  }
  return /^[fn]$/i.test(text) ? false : invalid(field, text, "boolean", to);
}

/** Which block a memo is in, or nothing when there is none. `NaN` when it is no number. */
export function blockOf(
  { offset, width }: PlacedField,
  bytes: Uint8Array,
  rowAt: number,
): number | undefined {
  const start = rowAt + offset;
  if (width === 4) {
    return viewOf(bytes).getUint32(start, true) || undefined;
  }
  const text = plainText(bytes, start, endOfText(bytes, start, start + width));
  return /^\d*$/.test(text) ? Number(text) || undefined : Number.NaN;
}

function memoReaderOf(
  field: PlacedField,
  decoder: Decoder,
  findMemo: FindMemo | undefined,
): ReadValue {
  return (bytes, rowAt, to) => {
    const block = blockOf(field, bytes, rowAt);
    if (findMemo === undefined || block === undefined) {
      return null;
    }
    const memo = Number.isNaN(block) ? "notThere" : findMemo(block);
    if (typeof memo === "string") {
      const why = memo === "notText" ? "is not text" : "is not in the file";
      to.report("invalidValue", `the memo of ${field.name} ${why}`);
      return null;
    }
    return memo.length === 0 ? null : decoder.decode(memo, 0, memo.length);
  };
}

/** How the values of a field are read. */
export function valueReader(
  field: PlacedField,
  decoder: Decoder,
  options: AttributeOptions,
  findMemo?: FindMemo,
): ReadValue {
  const read = plainReader(field, decoder, options, findMemo);
  const { nullBit } = field;
  return nullBit === undefined
    ? read
    : (bytes, rowAt, to) => (isSet(nullBit, bytes, rowAt) ? null : read(bytes, rowAt, to));
}

const isSet = ({ offset, mask }: PlacedBit, bytes: Uint8Array, rowAt: number): boolean =>
  ((bytes[rowAt + offset] ?? 0) & mask) !== 0;

function plainReader(
  field: PlacedField,
  decoder: Decoder,
  options: AttributeOptions,
  findMemo: FindMemo | undefined,
): ReadValue {
  const { offset, width, type } = field;
  if (type === "M") {
    return memoReaderOf(field, decoder, findMemo);
  }
  if (type === "C" || type === "V") {
    const { lengthBit } = field;
    return (bytes, rowAt) => {
      const start = rowAt + offset;
      const hasLength = lengthBit !== undefined && isSet(lengthBit, bytes, rowAt);
      const length = hasLength ? (bytes[start + width - 1] ?? 0) : width;
      const end = endOfText(bytes, start, start + Math.min(length, width));
      return end === start ? null : decoder.decode(bytes, start, end, start + width);
    };
  }
  const ofFoxpro = foxproReader(field, options);
  if (ofFoxpro !== undefined) {
    return ofFoxpro;
  }
  const textAt = (bytes: Uint8Array, rowAt: number): string => {
    const start = rowAt + offset;
    return plainText(bytes, start, endOfText(bytes, start, start + width));
  };
  switch (type) {
    case "D":
      return (bytes, rowAt, to) => dateOf(field, textAt(bytes, rowAt), to);
    case "L":
      return (bytes, rowAt, to) => booleanOf(field, textAt(bytes, rowAt), to);
    default:
      return (bytes, rowAt, to) => numberOf(field, textAt(bytes, rowAt), options, to);
  }
}
