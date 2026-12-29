/**
 * Reads one file that is made to do harm: `node hostile.mjs <library> <number>`. Prints JSON with the
 * time and the memory that it took. `compare.mjs` stops it when it takes too long. Without a number it
 * prints the names of the files.
 */
import process from "node:process";

import { bytesOf, numbered, numberedSet, partsRecord, pointRecord, table, utf8 } from "./files.mjs";
import { LOADERS } from "./tools.mjs";

const HUGE = 0x7f_ff_ff_f0;
const box = ["double", [0, 0, 1, 1]];
const set = (code, record) => numberedSet(code, [record]);
const zeroLength = numberedSet(1, [pointRecord(1, 1), pointRecord(2, 2)]);
zeroLength.shp.fill(0, 104, 108);
zeroLength.shx.fill(0, 104, 108);
const negative = numberedSet(1, [pointRecord(1, 1), pointRecord(2, 2)]);
new DataView(negative.shp.buffer).setInt32(104, -4);
new DataView(negative.shx.buffer).setInt32(104, -4);

const point = { ...numberedSet(1, [pointRecord(1, 1)]) };
const FILES = {
  "2 billion positions in 100 bytes": set(
    3,
    bytesOf(["int", [3]], box, ["int", [1, HUGE, 0]], box),
  ),
  "2 billion parts in 100 bytes": set(5, bytesOf(["int", [5]], box, ["int", [HUGE, 4, 0]], box)),
  "2 billion points in 100 bytes": set(8, bytesOf(["int", [8]], box, ["int", [HUGE]], box)),
  "a record of no length": zeroLength,
  "a record of negative length": negative,
  "4 billion rows in a table of one": { ...point, dbf: numbered(1, { statedRows: 0xff_ff_ff_ff }) },
  "a field with the name __proto__": {
    ...point,
    dbf: table([["__proto__", "C", 5]], [["x"]]),
    cpg: utf8("UTF-8"),
  },
  "parts in the wrong order": set(
    3,
    partsRecord(3, [
      [0, 0, 1, 1],
      [2, 2, 3, 3],
    ]).map((value, i) => (i === 44 ? 200 : value)),
  ),
};

const [, , name, number] = process.argv;
if (number === undefined) {
  console.log(JSON.stringify(Object.keys(FILES)));
} else {
  const { log } = console;
  for (const method of ["log", "warn", "error", "info"]) {
    console[method] = () => {};
  }
  const tool = await LOADERS[name]();
  const [start, before] = [performance.now(), process.memoryUsage().rss];
  let result = "read";
  try {
    await tool.features(Object.values(FILES)[number]);
  } catch (error) {
    result = `refused: ${String(error?.message ?? error).slice(0, 100)}`;
  }
  const milliseconds = Math.round(performance.now() - start);
  const megabytes = Math.round((process.resourceUsage().maxRSS * 1024 - before) / 1e6);
  log(JSON.stringify({ milliseconds, megabytes, result, isPolluted: "x" in {} }));
  process.exit(0);
}
