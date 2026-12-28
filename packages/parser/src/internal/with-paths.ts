import type { ErrorOptions, ShapefileReport } from "../report-types.js";
import { ShapefileError } from "./error.js";

/** The files of a set, by their extension. */
type Files<T> = ReadonlyMap<string, T>;

/** The name of a set: its path without the folders. */
export function nameOfPath(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The files of a set that are not among those that are read. */
export function unread<T>(files: Files<T>, read: readonly string[]): T[] {
  return [...files].filter(([extension]) => !read.includes(extension)).map(([, file]) => file);
}

/** Adds the path of the file to a report. */
function located(
  files: Files<{ readonly path: string }>,
  report: ShapefileReport,
): ShapefileReport {
  const path = files.get(report.file)?.path;
  return path === undefined ? report : { ...report, path };
}

/** Tells `onReport` of the application, with the path of the file. */
export function reportWithPath(
  files: Files<{ readonly path: string }>,
  { onReport }: ErrorOptions,
  report: ShapefileReport,
): void {
  onReport?.(located(files, report));
}

/**
 * Runs `read` with an `onReport` that adds the paths of the files. An error gets
 * the path too. With `errors: "report"` it is reported, and there is no result.
 */
export function withPaths<T>(
  files: Files<{ readonly path: string }>,
  options: ErrorOptions,
  read: (options: Required<Pick<ErrorOptions, "onReport">>) => T,
): T | undefined {
  const onReport = (report: ShapefileReport): void => reportWithPath(files, options, report);
  try {
    return read({ onReport });
  } catch (error) {
    onFailure(files, options, error);
    return undefined;
  }
}

/** Throws an error again with the path of its file, or reports it. */
export function onFailure(
  files: Files<{ readonly path: string }>,
  options: ErrorOptions,
  error: unknown,
): void {
  if (!(error instanceof ShapefileError)) {
    throw error;
  }
  const { reason, file, record, offset, message } = error;
  const report = { reason, file, offset, message, ...(record !== undefined && { record }) };
  if (options.errors !== "report") {
    throw new ShapefileError(located(files, report));
  }
  reportWithPath(files, options, report);
}
