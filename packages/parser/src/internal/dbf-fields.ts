import type { AttributeValue } from "../dbf-types.js";
import type { AttributesInput, FieldInput } from "../write-types.js";
import { dayOf } from "./dates.js";
import type { Reporter } from "./reporter.js";
import { encodeText } from "./text.js";

/** The widest field that all programs read. */
export const MAX_WIDTH = 254;
/** What a field of numbers has that need all of their digits: as much as `-1.2345678901234567e-100`. */
const FLOAT = { type: "F", width: 24, decimals: 15 } as const;
const WRITTEN_TYPES = "CNFDL";
/** Types that are read, and written as another. */
const OTHER_TYPES = "IBYTVM";
/** What FoxPro has for itself. */
const NULL_FLAGS = "0";

/** A field as it goes into the file. */
export interface WrittenField {
  /** The name of the attribute. */
  readonly name: string;
  readonly type: string;
  readonly width: number;
  readonly decimals: number;
}

type Layout = Omit<WrittenField, "name">;

const isEmpty = (value: AttributeValue | undefined): value is null | undefined =>
  value === null || value === undefined;

/** Whether it is a number that can be written. */
const isFiniteNumber = (value: AttributeValue): value is number | bigint =>
  typeof value === "bigint" || (typeof value === "number" && Number.isFinite(value));

/** The value of an attribute, and not what every object has. */
export function valueIn(row: AttributesInput, name: string): AttributeValue | undefined {
  return Object.hasOwn(row, name) ? row[name] : undefined;
}

/** How many digits are after the point, or nothing for a number that needs an exponent, or is not a safe integer. */
function decimalsOf(value: number): number | undefined {
  if (Number.isInteger(value)) {
    // As an integer, a reader could not tell whether it lost digits.
    return Number.isSafeInteger(value) ? 0 : undefined;
  }
  const text = String(value);
  if (text.includes("e")) {
    return undefined;
  }
  const point = text.indexOf(".");
  return point === -1 ? 0 : text.length - point - 1;
}

/** The layout for numbers: a fixed number of decimals when that keeps them all as they are. */
function layoutOfNumbers(values: readonly (number | bigint)[]): Layout {
  let decimals = 0;
  for (const value of values) {
    const own = typeof value === "bigint" ? 0 : decimalsOf(value);
    if (own === undefined) {
      return FLOAT;
    }
    decimals = Math.max(decimals, own);
  }
  let width = 1;
  for (const value of values) {
    const text = typeof value === "bigint" ? String(value) : value.toFixed(decimals);
    if (decimals > 0 && Number(text) !== Number(value)) {
      return FLOAT;
    }
    width = Math.max(width, text.length);
  }
  return decimals > FLOAT.decimals || (decimals > 0 && width > FLOAT.width)
    ? FLOAT
    : { type: "N", width, decimals };
}

function widthOfText(values: readonly AttributeValue[]): number {
  const longest = values.reduce<number>(
    (most, value) => Math.max(most, encodeText(String(value)).length),
    1,
  );
  return Math.min(longest, MAX_WIDTH);
}

/** The layout for values of any type. */
function layoutOfValues(name: string, values: readonly AttributeValue[], to: Reporter): Layout {
  const types = new Set(values.map((value) => typeof value));
  const numbers = values.filter((value) => typeof value === "number" || typeof value === "bigint");
  if (values.length > 0 && numbers.length === values.length) {
    // The others are reported when they are written.
    return layoutOfNumbers(numbers.filter((value) => isFiniteNumber(value)));
  }
  if (types.size === 1 && types.has("boolean")) {
    return { type: "L", width: 1, decimals: 0 };
  }
  if (types.size > 1) {
    to.report("mixedField", `The field ${name} has values of several types. They become text`);
  } else if (values.length > 0 && values.every((value) => dayOf(String(value)) !== undefined)) {
    return { type: "D", width: 8, decimals: 0 };
  }
  return { type: "C", width: widthOfText(values), decimals: 0 };
}

/** The layout for a type that the application gives. */
function layoutOfType(field: FieldInput, type: string, values: () => AttributeValue[]): Layout {
  switch (type) {
    case "D":
      return { type, width: 8, decimals: 0 };
    case "L":
      return { type, width: 1, decimals: 0 };
    case "C":
      return { type, width: field.width ?? widthOfText(values()), decimals: 0 };
    default: {
      const own = layoutOfNumbers(values().filter((value) => isFiniteNumber(value)));
      const added = (field.decimals ?? 0) - own.decimals;
      // The first decimal needs a point too.
      const more = added > 0 && own.decimals === 0 ? added + 1 : added;
      return {
        type,
        width: field.width ?? own.width + Math.max(0, more),
        decimals: field.decimals ?? (field.width === undefined ? own.decimals : 0),
      };
    }
  }
}

/** The names of all attributes, in the order in which they first come. */
function namesOf(rows: readonly AttributesInput[]): string[] {
  const names = new Set<string>();
  for (const row of rows) {
    for (const name of Object.keys(row)) {
      names.add(name);
    }
  }
  return [...names];
}

/** Works out the fields of a table. */
export function fieldsFor(
  given: readonly FieldInput[] | undefined,
  rows: readonly AttributesInput[],
  to: Reporter,
): WrittenField[] {
  const all = namesOf(rows);
  const inputs = given ?? all.map((name): FieldInput => ({ name }));
  if (given !== undefined) {
    const known = new Set(given.map(({ name }) => name));
    for (const name of all.filter((other) => !known.has(other))) {
      to.report("unknownField", `The fields have no ${name}. It is left out`);
    }
  }
  return inputs.flatMap((input): WrittenField[] => {
    const { name } = input;
    if (input.type === NULL_FLAGS) {
      return [];
    }
    const stated = input.type?.toUpperCase();
    // Fields of FoxPro become those that every program reads, for the values that they have.
    const isOther = stated !== undefined && stated.length === 1 && OTHER_TYPES.includes(stated);
    const type = isOther ? undefined : stated;
    if (type !== undefined && !(type.length === 1 && WRITTEN_TYPES.includes(type))) {
      to.report("unknownField", `The field ${name} has the type ${type}, which is not written`);
      return [];
    }
    const values = () =>
      rows
        .map((row) => valueIn(row, name))
        .filter((value): value is AttributeValue => !isEmpty(value));
    const own = type === undefined ? layoutOfValues(name, values(), to) : undefined;
    const isPlain = isOther || (input.width === undefined && input.decimals === undefined);
    const layout =
      own !== undefined && isPlain ? own : layoutOfType(input, type ?? own?.type ?? "C", values);
    if (!Number.isInteger(layout.width) || layout.width < 1 || layout.width > 255) {
      to.fail("tooLarge", `The field ${name} cannot have a width of ${layout.width}`);
    }
    return [{ name, ...layout }];
  });
}
