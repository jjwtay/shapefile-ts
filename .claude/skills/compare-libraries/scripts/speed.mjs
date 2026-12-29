/**
 * Times one library: `node speed.mjs <library>`. Prints JSON with the median and the least time in
 * milliseconds for each file. `compare.mjs` runs it several times, in turns with the others.
 */
import process from "node:process";

import { numberedSet, partsRecord, pointRecord, table } from "./files.mjs";
import { LOADERS } from "./tools.mjs";

const MIN_RUNS = 3;
const MAX_TIME = 700;

const FIELDS = [
  ["id", "N", 9],
  ["name", "C", 24],
  ["area", "N", 14, 3],
  ["day", "D", 8],
  ["open", "L", 1],
];
const attributes = (count) =>
  table(
    FIELDS,
    Array.from({ length: count }, (_, i) => [
      String(i).padStart(9),
      `Place number ${i}`,
      (i * 1.125).toFixed(3).padStart(14),
      "20261228",
      i % 2 === 0 ? "T" : "F",
    ]),
  );
const ring = (i) => {
  const [x, y] = [-170 + (i % 340), -80 + (i % 160)];
  return Array.from({ length: 201 }, (_, j) => {
    // Clockwise, and closed exactly.
    const angle = (-(j % 200) / 200) * 2 * Math.PI;
    return [x + Math.cos(angle) / 3, y + Math.sin(angle) / 3];
  }).flat();
};
const [POINTS, POLYGONS, WRITTEN] = [50_000, 3000, 10_000];
const points = numberedSet(
  1,
  Array.from({ length: POINTS }, (_, i) => pointRecord(i % 180, i % 90)),
);
const polygons = numberedSet(
  5,
  Array.from({ length: POLYGONS }, (_, i) => partsRecord(5, [ring(i)])),
);
points.dbf = attributes(POINTS);
polygons.dbf = attributes(POLYGONS);
const collection = {
  type: "FeatureCollection",
  features: Array.from({ length: WRITTEN }, (_, i) => ({
    type: "Feature",
    properties: { id: i, name: `Place number ${i}`, area: i * 1.125, open: i % 2 === 0 },
    geometry: { type: "Point", coordinates: [i % 180, i % 90] },
  })),
};

const { log } = console;
for (const method of ["log", "warn", "error", "info"]) {
  console[method] = () => {};
}
const tool = await LOADERS[process.argv[2]]();

async function time(count, task) {
  const times = [];
  const begin = performance.now();
  let found;
  while (times.length < MIN_RUNS || performance.now() - begin < MAX_TIME) {
    const start = performance.now();
    found = await task();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const [median, best] = [times[Math.floor(times.length / 2)], times[0]].map((ms) =>
    Math.round(ms),
  );
  return { median, best, isComplete: found === count };
}

const result = {};
if (tool.features !== undefined) {
  result.points = await time(POINTS, async () => (await tool.features(points)).length);
  result.polygons = await time(POLYGONS, async () => (await tool.features(polygons)).length);
}
if (tool.records !== undefined) {
  result["points, typed arrays"] = await time(POINTS, () => tool.records(points).length);
  result["polygons, typed arrays"] = await time(POLYGONS, () => tool.records(polygons).length);
}
if (tool.write !== undefined) {
  result.write = await time(WRITTEN, async () => {
    const [{ shx }] = await tool.write(collection, { type: "Point", hasZ: false });
    return (shx.length - 100) / 8;
  });
}
log(JSON.stringify(result));
process.exit(0);
