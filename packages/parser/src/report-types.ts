/** What is told about files that are not as they should be. */

/**
 * Why there is a {@link ShapefileReport} or a {@link ShapefileError}. The first
 * ones are errors, and the others are repaired, or read as they are.
 *
 * - `wrongFormat`: it is not a file of this kind. Always thrown.
 * - `unknownType`: the shape has a type that does not exist.
 * - `invalidRecord`: the counts or offsets of the record cannot be right.
 * - `cutOff`: the file ends within a record. The records before it are given.
 * - `inexactInteger`: a number cannot hold the integer. See `inexactIntegers`.
 * - `unknownEncoding`: there is no such encoding. It is guessed.
 * - `unexpectedAttributes`: `isAttributes` says no. The record is left out.
 *
 * Of a `.shp`:
 *
 * - `missingIndex`: there is no `.shx`. It is made again from the `.shp`.
 * - `wrongIndex`: the `.shx` does not fit the `.shp`, and is made again, or the
 *   `.qix` or the `.sbn` does not fit, and is not used.
 * - `wrongVersion`: the header has another version than 1000.
 * - `wrongLength`: the header states another length than the file has. Of a
 *   `.dbf`: it states fewer rows, and only these are read.
 * - `otherType`: the shape has another type than the file. It is given as it is.
 * - `emptyPart`: a part has no positions. It is left out.
 * - `noPoints`: the shape has no positions, or no parts. It is given as `null`.
 * - `notANumber`: a position is not a number. A point is given as `null`, and
 *   other shapes as they are.
 *
 * Of a `.dbf`:
 *
 * - `guessedEncoding`: nothing says which encoding the text has. The message says
 *   which one is used.
 * - `duplicateField`: two fields have the same name. The second gets another.
 * - `unknownField`: a field has a type that is not read. It is left out.
 * - `invalidValue`: a value is not of the type of its field, or a memo is not in
 *   its file, or not text. It is `null`.
 * - `missingMemos`: there is no `.dbt` or `.fpt`. The memos are `null`.
 *
 * Of both together:
 *
 * - `missingAttributes`: there are fewer rows than shapes. They are `null`.
 * - `missingShape`: there are fewer shapes than rows. They are `null`.
 *
 * When writing, these are errors:
 *
 * - `otherType`, `invalidRecord`, `notANumber`: the shape cannot be in the file.
 * - `invalidValue`, `doesNotFit`: the value cannot be in its field. A `number` that
 *   is not finite is `null` in a field without a type, which is only reported.
 * - `tooLarge`: a file would have more than 2 GB, or more fields than it can have.
 *   Always thrown.
 *
 * And these are not:
 *
 * - `missingZ`: other shapes have Z, and this one has not. It gets 0.
 * - `tooShort`: a line has fewer than two positions, or a ring fewer than four.
 * - `renamedField`: the name was too long, or there was one already.
 * - `mixedField`: the values are of several types. They are written as text.
 * - `addedField`: there are no attributes. A table needs a field, so it gets `FID`.
 * - `cutText`: the text is longer than its field.
 * - `roundedNumber`: the number has more digits than its field.
 * - `leftOutIndex`: the file is an index of what was read, and would not fit.
 */
export type ReportReason =
  | "wrongFormat"
  | "unknownType"
  | "invalidRecord"
  | "cutOff"
  | "inexactInteger"
  | "unknownEncoding"
  | "unexpectedAttributes"
  | "missingIndex"
  | "wrongIndex"
  | "wrongVersion"
  | "wrongLength"
  | "otherType"
  | "emptyPart"
  | "noPoints"
  | "notANumber"
  | "guessedEncoding"
  | "duplicateField"
  | "unknownField"
  | "invalidValue"
  | "missingMemos"
  | "missingAttributes"
  | "missingShape"
  | "doesNotFit"
  | "tooLarge"
  | "missingZ"
  | "tooShort"
  | "renamedField"
  | "mixedField"
  | "addedField"
  | "cutText"
  | "roundedNumber"
  | "leftOutIndex";

/** Something in a file that is not as it should be. */
export interface ShapefileReport {
  /** Why. A later version can add reasons, so handle one that you do not know as well. */
  readonly reason: ReportReason | (string & {});
  /** Which file of the set it is about, by its extension, such as `"shp"`. */
  readonly file: string;
  /** The path of the file, when it was one of several. */
  readonly path?: string;
  /** The number of the record, from 1. Left out for the file as a whole. */
  readonly record?: number;
  /** Where the record, or the file, begins, in bytes. */
  readonly offset: number;
  /** What it is, for people. */
  readonly message: string;
}

/** What happens to errors in a file. */
export interface ErrorOptions {
  /**
   * What happens to a record that cannot be read: `"throw"` throws a
   * {@link ShapefileError}, and `"report"` gives it without its shape or value
   * and tells `onReport`.
   *
   * @defaultValue `"throw"`
   */
  readonly errors?: "throw" | "report";
  /** Called for all that is repaired or left out, whatever `errors` is. */
  readonly onReport?: (report: ShapefileReport) => void;
}
