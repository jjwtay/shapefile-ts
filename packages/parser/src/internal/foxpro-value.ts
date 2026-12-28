import type { AttributeOptions, AttributeValue } from "../dbf-types.js";
import type { PlacedField } from "./dbf-header.js";
import type { ReadValue } from "./dbf-value.js";
import { attempt, type Reporter } from "./reporter.js";

const DAY = 86_400_000;
const SECOND = 1000;
/** The Julian day of January 1, 1970. */
const JULIAN_1970 = 2_440_588;
/** Eight spaces, which some programs write for an empty value. */
const SPACES = 0x2020_2020;

const viewAt = (bytes: Uint8Array, at: number, width: number): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset + at, width);

/** A day and a time without a time zone. The file has it with small errors of rounding. */
function dateTimeOf(view: DataView): string | null {
  const day = view.getInt32(0, true);
  if (day === 0 || day === SPACES) {
    return null;
  }
  const time = (day - JULIAN_1970) * DAY + Math.round(view.getInt32(4, true) / SECOND) * SECOND;
  const text = Number.isNaN(new Date(time).getTime()) ? "" : new Date(time).toISOString();
  return /^\d{4}-/.test(text) ? text.slice(0, 19) : null;
}

function moneyOf(
  field: PlacedField,
  parts: bigint,
  options: AttributeOptions,
  to: Reporter,
): AttributeValue {
  const { inexactIntegers = "error" } = options;
  const digits = String(parts < 0n ? -parts : parts).padStart(5, "0");
  const text = `${parts < 0n ? "-" : ""}${digits.slice(0, -4)}.${digits.slice(-4)}`;
  if (inexactIntegers === "text") {
    return text;
  }
  if (inexactIntegers === "error" && !Number.isSafeInteger(Number(parts))) {
    return (
      attempt(options, () =>
        to.fail("inexactInteger", `${field.name} is ${text}, which a number would change`),
      ) ?? null
    );
  }
  return Number(text);
}

/** How the values of a field of FoxPro are read, or nothing when it is none. */
export function foxproReader(field: PlacedField, options: AttributeOptions): ReadValue | undefined {
  const { type, width, offset } = field;
  const from = (bytes: Uint8Array, rowAt: number) => viewAt(bytes, rowAt + offset, width);
  switch (`${type}${width}`) {
    case "I4":
      return (bytes, rowAt) => from(bytes, rowAt).getInt32(0, true);
    case "B8":
      return (bytes, rowAt) => {
        const value = from(bytes, rowAt).getFloat64(0, true);
        return Number.isFinite(value) ? value : null;
      };
    case "Y8":
      return (bytes, rowAt, to) =>
        moneyOf(field, from(bytes, rowAt).getBigInt64(0, true), options, to);
    case "T8":
      return (bytes, rowAt) => dateTimeOf(from(bytes, rowAt));
    default:
      return undefined;
  }
}
