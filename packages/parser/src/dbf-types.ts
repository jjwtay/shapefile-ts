/** The types of what is read from a `.dbf`. */
import type { ErrorOptions } from "./report-types.js";

/** The value of an attribute. A date is text such as `2026-12-28`, since a `Date` has a time zone. */
export type AttributeValue = string | number | bigint | boolean | null;

/** The attributes of a record, by the names of the fields. */
export type Attributes = Readonly<Record<string, AttributeValue>>;

/** A field: a column of the table. */
export interface DbfField {
  /** The name, of at most 10 or 11 bytes in the file. */
  readonly name: string;
  /**
   * The type as the file has it: `C` for text, `N` and `F` for numbers, `D` for
   * dates, `L` for booleans and `M` for memos. Tables of FoxPro also have `I`, `B`
   * and `Y` for numbers, `T` for a date with a time, and `V` for text. Fields of
   * other types are not read.
   */
  readonly type: string;
  /** How many bytes each value has. */
  readonly width: number;
  /** How many of them are after the decimal point. */
  readonly decimals: number;
}

/** A row of a `.dbf`. */
export interface DbfRecord {
  /** The number of the row, from 1: its place in the file, by which it belongs to a shape. */
  readonly number: number;
  /** Whether the row is deleted. Only with `deleted: "mark"`. */
  readonly deleted?: true;
  readonly attributes: Attributes;
}

/** The content of a `.dbf`. */
export interface Dbf {
  readonly fields: readonly DbfField[];
  /** The encoding that the text was read with, such as `utf-8`. */
  readonly encoding: string;
  readonly records: readonly DbfRecord[];
}

/** How the attributes are read. */
export interface AttributeOptions extends ErrorOptions {
  /**
   * The encoding of the text, such as `"windows-1251"` or `"cp850"`, whatever the
   * files say. Without it, the `.cpg` tells, then the header of the `.dbf`. When
   * nothing does, it is UTF-8 if all text can be, an encoding of Cyrillic or
   * Greek if the text clearly is that, and Windows-1252 otherwise. `openShapefile`
   * only looks at the first 64 KB of the `.dbf` for that.
   */
  readonly encoding?: string;
  /**
   * What happens to an integer that a `number` would change, above
   * 9007199254740991. `"error"` is an error, and `"round"` takes the nearest
   * number. With `"bigint"` and `"text"`, all values of a field that is wide
   * enough for such integers are that: a field with more than 15 digits and no
   * decimals. Amounts of money of FoxPro are text with `"text"`, and numbers with
   * `"bigint"`.
   *
   * @defaultValue `"error"`
   */
  readonly inexactIntegers?: "error" | "round" | "bigint" | "text";
  /**
   * What happens to rows that are deleted, but still in the file: `"leaveOut"`
   * leaves them out, and `"mark"` gives them with `deleted: true`.
   *
   * @defaultValue `"leaveOut"`
   */
  readonly deleted?: "leaveOut" | "mark";
}

/** How {@link readDbf} reads. */
export interface ReadDbfOptions extends AttributeOptions {
  /** The content of the `.cpg`, which names the encoding. */
  readonly cpg?: string | Uint8Array | ArrayBufferLike;
  /** The content of the `.dbt`, with the memos of a table of dBase. */
  readonly dbt?: Uint8Array | ArrayBufferLike;
  /** The content of the `.fpt`, with the memos of a table of FoxPro. */
  readonly fpt?: Uint8Array | ArrayBufferLike;
}
