/** The type of what {@link fieldNames} gives. */

/** The names of a field in the metadata. */
export interface FieldNames {
  /** The whole name, which a `.dbf` cuts after 10 bytes. */
  readonly name: string;
  /** The name to show, when it is another one. */
  readonly alias?: string;
}
