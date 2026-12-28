/** The year, month and day of text such as `2026-12-28`, or nothing when there is no such day. */
export function dayOf(text: string): readonly [string, string, string] | undefined {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) ?? [];
  if (year === undefined || month === undefined || day === undefined) {
    return undefined;
  }
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text)
    ? [year, month, day]
    : undefined;
}
