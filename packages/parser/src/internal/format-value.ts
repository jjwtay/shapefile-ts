import type { AttributeValue } from "../dbf-types.js";
import { dayOf } from "./dates.js";
import type { WrittenField } from "./dbf-fields.js";
import { cutText } from "./dbf-names.js";
import type { Reporter } from "./reporter.js";
import { encodeText } from "./text.js";

const EMPTY = new Uint8Array(0);

/** The value of a field as bytes, with those that numbers have in front of them. */
export interface Formatted {
  readonly bytes: Uint8Array;
  readonly isRight: boolean;
}

function wrong({ name, type }: WrittenField, value: AttributeValue, { fail }: Reporter): never {
  return fail(
    "invalidValue",
    `${name} is ${String(value)}, which a field of type ${type} cannot have`,
  );
}

function formatText(
  { name, width }: WrittenField,
  value: AttributeValue,
  to: Reporter,
): Uint8Array {
  const text = String(value);
  const zero = text.indexOf("\0");
  const bytes = encodeText(zero === -1 ? text : text.slice(0, zero));
  const cut = cutText(bytes, width);
  if (zero !== -1 || cut.length < bytes.length) {
    to.report("cutText", `${name} is longer than its field, or has a zero in it, and is cut`);
  }
  return cut;
}

/** The text of a number, with as many digits as there is room for. */
function formatNumber(field: WrittenField, value: number, to: Reporter): string {
  const { name, width, decimals } = field;
  const fixed = value.toFixed(decimals);
  if (fixed.length <= width && Number(fixed) === value) {
    return fixed;
  }
  if (decimals > 0) {
    const shortest = String(value);
    if (shortest.length <= width) {
      return shortest;
    }
    for (let digits = 17; digits > 0; digits -= 1) {
      const text = String(Number(value.toPrecision(digits)));
      if (text.length <= width) {
        to.report("roundedNumber", `${name} is ${value}, and is written as ${text}`);
        return text;
      }
    }
  }
  return to.fail(
    "doesNotFit",
    `${name} is ${value}, which does not fit in ${width} bytes with ${decimals} decimals`,
  );
}

function formatNumeric(field: WrittenField, value: AttributeValue, to: Reporter): Uint8Array {
  if (typeof value === "bigint") {
    const text = String(value);
    return text.length <= field.width
      ? encodeText(text)
      : to.fail(
          "doesNotFit",
          `${field.name} is ${text}, which does not fit in ${field.width} bytes`,
        );
  }
  if (typeof value !== "number") {
    return wrong(field, value, to);
  }
  if (!Number.isFinite(value)) {
    to.report("invalidValue", `${field.name} is ${value}, and is written as empty`);
    return EMPTY;
  }
  return encodeText(formatNumber(field, value, to));
}

/** The bytes of a value for its field. */
export function formatValue(
  field: WrittenField,
  value: AttributeValue | undefined,
  to: Reporter,
): Formatted {
  const isRight = field.type === "N" || field.type === "F";
  if (value === null || value === undefined) {
    return { bytes: field.type === "L" ? encodeText("?") : EMPTY, isRight };
  }
  switch (field.type) {
    case "C":
      return { bytes: formatText(field, value, to), isRight };
    case "D": {
      const day = typeof value === "string" ? dayOf(value) : undefined;
      return { bytes: encodeText((day ?? wrong(field, value, to)).join("")), isRight };
    }
    case "L":
      return {
        bytes: encodeText(
          typeof value === "boolean" ? (value ? "T" : "F") : wrong(field, value, to),
        ),
        isRight,
      };
    default:
      return { bytes: formatNumeric(field, value, to), isRight };
  }
}
