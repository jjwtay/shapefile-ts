import type { ShapefileReport } from "../report-types.js";

/** A file, or a record of it, that cannot be read. */
export class ShapefileError extends Error implements ShapefileReport {
  override readonly name = "ShapefileError";
  /** Why it cannot be read. */
  readonly reason: ShapefileReport["reason"];
  /** Which file of the set it is about, by its extension. */
  readonly file: string;
  /** The path of the file, when it was one of several. */
  readonly path?: string;
  /** Where the record, or the file, begins, in bytes. */
  readonly offset: number;
  /** The number of the record, from 1. Left out for the file as a whole. */
  readonly record?: number;

  /** @param report - What is wrong, and where. */
  constructor(report: ShapefileReport) {
    super(report.message);
    this.reason = report.reason;
    this.file = report.file;
    this.offset = report.offset;
    if (report.path !== undefined) {
      this.path = report.path;
    }
    if (report.record !== undefined) {
      this.record = report.record;
    }
  }
}
