import type { ErrorOptions, ReportReason, ShapefileReport } from "../report-types.js";
import { ShapefileError } from "./error.js";

/** Tells what is wrong with one record, or with a file. */
export interface Reporter {
  /** Tells `onReport` about something that does not keep the record from being read. */
  readonly report: (reason: ReportReason, message: string) => void;
  /** Throws, since the record cannot be read. */
  readonly fail: (reason: ReportReason, message: string) => never;
}

/** A reporter for the record at `offset` of a file, or for the file when there is no number. */
export function reporter(
  options: ErrorOptions,
  file: string,
  offset: number,
  record?: number,
): Reporter {
  const reportOf = (reason: ReportReason, message: string): ShapefileReport =>
    record === undefined
      ? { reason, file, offset, message }
      : { reason, file, record, offset, message: `Record ${record}: ${message}` };
  return {
    report: (reason, message) => options.onReport?.(reportOf(reason, message)),
    fail: (reason, message) => {
      throw new ShapefileError(reportOf(reason, message));
    },
  };
}

/** Tells `onReport` about an error with `errors: "report"`, and throws it again otherwise. */
function onError(options: ErrorOptions, error: unknown): undefined {
  if (options.errors !== "report" || !(error instanceof ShapefileError)) {
    throw error;
  }
  const { reason, file, record, offset, message } = error;
  options.onReport?.(
    record === undefined
      ? { reason, file, offset, message }
      : { reason, file, record, offset, message },
  );
  return undefined;
}

/** Runs `read`. With `errors: "report"`, an error is told to `onReport`, and there is no result. */
export function attempt<T>(options: ErrorOptions, read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    return onError(options, error);
  }
}

/** The same as {@link attempt} for what is read in time. */
export async function attemptAsync<T>(
  options: ErrorOptions,
  read: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    return onError(options, error);
  }
}
