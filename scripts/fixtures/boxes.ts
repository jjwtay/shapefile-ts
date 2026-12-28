/** The boxes that GDAL is asked for: which records of a zip are in them. */

/** A question to GDAL. */
export interface BoxQuery {
  /** The zip, without its extension. */
  readonly name: string;
  /** West, south, east and north. */
  readonly box: readonly [number, number, number, number];
}

const NAMES = ["ne_110m_admin_0_countries", "ne_110m_populated_places_simple"] as const;

export const BOXES: readonly BoxQuery[] = NAMES.flatMap((name) => [
  { name, box: [5, 45, 12, 50] },
  { name, box: [-80, -10, -60, 12.5] },
  { name, box: [170, -50, 180, -30] },
  { name, box: [-30, -30, -20, -20] },
  { name, box: [-180, -90, 180, 90] },
]);

/** The zips that get an index. */
export const INDEXED: readonly string[] = NAMES;
