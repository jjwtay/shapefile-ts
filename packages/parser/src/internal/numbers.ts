/** Lists of numbers in a record, as typed arrays with memory of their own. */

const LITTLE_ENDIAN = new Uint8Array(Uint16Array.of(1).buffer)[0] === 1;

/** What the specification calls "no data": any measure below this. */
const NO_DATA = -1e38;

/** `count` doubles from `at`, which have to be there. */
export function readDoubles(bytes: Uint8Array, at: number, count: number): Float64Array {
  // The copy also aligns them, which a view on the file would not.
  const values = new Float64Array(bytes.slice(at, at + 8 * count).buffer);
  if (!LITTLE_ENDIAN) {
    const view = new DataView(values.buffer);
    values.forEach((_, i) => {
      values[i] = view.getFloat64(8 * i, true);
    });
  }
  return values;
}

/** Whether a measure stands for "no data". */
export function isNoData(measure: number): boolean {
  return Number.isNaN(measure) || measure < NO_DATA;
}

/** Like {@link readDoubles}, with `NaN` for "no data", or `undefined` when there is nothing else. */
export function readMeasures(
  bytes: Uint8Array,
  at: number,
  count: number,
): Float64Array | undefined {
  const measures = readDoubles(bytes, at, count);
  let some = false;
  for (let i = 0; i < count; i += 1) {
    if (isNoData(measures[i] ?? Number.NaN)) {
      measures[i] = Number.NaN;
    } else {
      some = true;
    }
  }
  return some ? measures : undefined;
}
