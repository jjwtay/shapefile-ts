import type { ReadShpOptions, ShpReport, ShpReportReason } from "../types.js";
import { ShapefileError } from "./error.js";

/** Tells what is wrong with one record, or with the file. */
export interface Reporter {
  /** Tells `onReport` about something that does not keep the record from being read. */
  readonly report: (reason: ShpReportReason, message: string) => void;
  /** Throws, since the record cannot be read. */
  readonly fail: (reason: ShpReportReason, message: string) => never;
}

function reportOf(
  reason: ShpReportReason,
  message: string,
  offset: number,
  record?: number,
): ShpReport {
  return record === undefined
    ? { reason, offset, message }
    : { reason, record, offset, message: `Record ${record}: ${message}` };
}

/** A reporter for the record at `offset`, or for the file when it has no number. */
export function reporter(options: ReadShpOptions, offset: number, record?: number): Reporter {
  return {
    report: (reason, message) => options.onReport?.(reportOf(reason, message, offset, record)),
    fail: (reason, message) => {
      throw new ShapefileError(reportOf(reason, message, offset, record));
    },
  };
}

/** Runs `read`. With `errors: "report"`, an error is told to `onReport`, and there is no result. */
export function attempt<T>(options: ReadShpOptions, read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (options.errors !== "report" || !(error instanceof ShapefileError)) {
      throw error;
    }
    const { reason, record, offset, message } = error;
    options.onReport?.(
      record === undefined ? { reason, offset, message } : { reason, record, offset, message },
    );
    return undefined;
  }
}
