import type { AttributeOptions, AttributeValue } from "../dbf-types.js";
import { endOfText, type PlacedField } from "./dbf-header.js";
import type { Decoder } from "./decoder.js";
import { attempt, type Reporter } from "./reporter.js";

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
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
  // Some programs write month/day/year, in a wider field.
  const date = text
    .replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3")
    .replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$1-$2");
  const time = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(date)
    ? date
    : invalid(field, text, "date", to);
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

/** How the values of a field are read. */
export function valueReader(
  field: PlacedField,
  decoder: Decoder,
  options: AttributeOptions,
): ReadValue {
  const { offset, width, type } = field;
  if (type === "C") {
    return (bytes, rowAt) => {
      const start = rowAt + offset;
      const end = endOfText(bytes, start, start + width);
      return end === start ? null : decoder.decode(bytes, start, end, start + width);
    };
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
