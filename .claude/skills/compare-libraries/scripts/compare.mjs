/**
 * Runs the whole comparison: `node compare.mjs <empty directory> [--local]`.
 *
 * It installs the newest versions of the other libraries in the directory, with our published
 * packages, or with those of this working tree for `--local`. All output goes to `results/` in
 * there. It ends with what changed since `previous.json`.
 */
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const SKILL = fileURLToPath(new URL("..", import.meta.url));
const REPOSITORY = resolve(SKILL, "../../..");
const PACKAGES = ["parser", "geojson", "zip-adapter-fflate"];
/** Those that read shapes, and those that only read tables or write. */
const READERS = [
  "shapefile-ts",
  "shpjs",
  "shapefile",
  "loaders.gl",
  "mapshaper",
  "rodeo",
  "ts-shapefile",
  "shapefile-wasm",
  "shp-kit",
];
const TOOLS = [...READERS, "shp-write", "dbffile", "dbase-reader"];
const SPEED_TOOLS = [...READERS, "shp-write"];
const SPEED_ROUNDS = 2;
/** At the same time. Some hostile files take a lot of memory. */
const AT_ONCE = 6;
const HOSTILE = { milliseconds: 6000, megabytes: 500 };

const args = process.argv.slice(2);
const isLocal = args.includes("--local");
const directory = args.find((arg) => !arg.startsWith("--"));
if (directory === undefined) {
  throw new Error("say in which empty directory to work");
}
const work = resolve(directory);
mkdirSync(work, { recursive: true });
if (readdirSync(work).length > 0) {
  throw new Error(`${work} is not empty`);
}
const results = join(work, "results");
mkdirSync(results);

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const npm = (options, cwd = work) =>
  execFileSync("npm", ["--loglevel=error", ...options], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

/** What to install for our packages. */
function ourPackages() {
  if (!isLocal) {
    return PACKAGES.map((name) => `@shapefile-ts/${name}@latest`);
  }
  const packed = join(work, "packed");
  mkdirSync(packed);
  npm(["run", "build"], REPOSITORY);
  for (const name of PACKAGES) {
    npm(["pack", "-w", `packages/${name}`, "--pack-destination", packed], REPOSITORY);
  }
  return readdirSync(packed).map((file) => join(packed, file));
}

/** Installs everything, and gives the versions of what is compared. */
function install() {
  writeFileSync(join(work, "package.json"), '{ "private": true, "type": "module" }');
  const compared = Object.keys(readJson(join(SKILL, "libraries.json")).compared);
  // The packages of loaders.gl only work together in the same version.
  const loaders = npm(["view", "@loaders.gl/geospatial", "version"]).trim();
  // The code of others: nothing of it may run while it is installed.
  const flags = ["--ignore-scripts", "--no-audit", "--no-fund", "--legacy-peer-deps"];
  npm([
    "install",
    "--prefer-online",
    ...flags,
    ...compared.filter((name) => !name.startsWith("@loaders.gl/")),
    `@loaders.gl/geospatial@${loaders}`,
    `@loaders.gl/core@${loaders}`,
    "esbuild",
    "fflate",
    ...ourPackages(),
  ]);
  return Object.fromEntries(
    [...PACKAGES.map((name) => `@shapefile-ts/${name}`), ...compared].map((name) => [
      name,
      readJson(join(work, "node_modules", name, "package.json")).version,
    ]),
  );
}

const failed = [];
const env = { ...process.env, SHAPEFILE_PACKAGES: join(REPOSITORY, "packages") };
const node = (options, timeout) =>
  run(process.execPath, options, { cwd: work, env, timeout, maxBuffer: 2 ** 26 });

/** Runs a script in the directory, and gives what it printed. */
async function script(name, ...options) {
  const label = [name, ...options].join(" ");
  try {
    return (await node([`${name}.mjs`, ...options], 60_000)).stdout;
  } catch (error) {
    failed.push(label);
    return `FAILED: ${label}\n${error.stdout ?? ""}\n${error.stderr || error.message}`;
  }
}

/** Runs the tasks, only some of them at the same time. */
async function inPool(tasks) {
  const left = [...tasks];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (left.length > 0) {
        await left.shift()();
      }
    }),
  );
}

/** `ok` when a library reads or refuses a hostile file soon, and without much memory. */
async function readHostile(tool, number) {
  const { milliseconds, megabytes } = HOSTILE;
  try {
    const options = ["--max-old-space-size=1000", "hostile.mjs", tool, String(number)];
    const result = JSON.parse((await node(options, milliseconds)).stdout);
    return result.isPolluted || result.megabytes > megabytes ? "too much memory" : "ok";
  } catch (error) {
    return error.killed ? "hangs" : "crashes";
  }
}

const versions = install();
cpSync(join(SKILL, "scripts"), work, { recursive: true });

const hostileNames = JSON.parse(await script("hostile"));
const hostile = Object.fromEntries(READERS.map((tool) => [tool, {}]));
await inPool([
  () => script("size"),
  ...TOOLS.map((tool) => async () => {
    writeFileSync(join(results, `${tool}.txt`), await script("judge", tool));
  }),
  ...READERS.flatMap((tool) =>
    hostileNames.map((name, number) => async () => {
      hostile[tool][name] = await readHostile(tool, number);
    }),
  ),
]);
// One after the other, and after everything else, so that they do not disturb each other. The least
// median counts: other programs only ever make a run slower.
const speed = {};
for (let round = 0; round < SPEED_ROUNDS; round += 1) {
  for (const tool of round % 2 === 0 ? SPEED_TOOLS : SPEED_TOOLS.toReversed()) {
    const output = await script("speed", tool);
    if (output.startsWith("FAILED")) {
      speed[tool] = { error: output.slice(0, 300) };
      continue;
    }
    for (const [task, time] of Object.entries(JSON.parse(output))) {
      const known = speed[tool]?.[task];
      if (known === undefined || time.median < known.median) {
        speed[tool] = { ...speed[tool], [task]: time };
      }
    }
  }
}

const read = (name) => {
  const path = join(results, `${name}.json`);
  return existsSync(path) ? readJson(path) : {};
};
const summary = {
  date: new Date().toISOString().slice(0, 10),
  node: process.version,
  ours: isLocal ? "working tree" : "published",
  versions,
  cases: Object.fromEntries(TOOLS.map((tool) => [tool, read(`cases-${tool}`)])),
  hostile: Object.fromEntries(
    READERS.map((tool) => [
      tool,
      Object.fromEntries(hostileNames.map((name) => [name, hostile[tool][name]])),
    ]),
  ),
  size: read("size"),
  speed,
};
writeFileSync(join(results, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);

// The report -----------------------------------------------------------------

/** Every key of either, so that what disappeared is noticed too. */
const keysOf = (...objects) => new Set(objects.flatMap((object) => Object.keys(object ?? {})));
const groupOf = (title) => title.slice(0, title.indexOf(":"));
const groups = [...new Set(Object.keys(summary.cases["shapefile-ts"]).map(groupOf))];
const kilobytes = (size) => (typeof size === "number" ? `${(size / 1000).toFixed(1)} KB` : size);

console.log("Versions:", JSON.stringify(versions));
console.log("\nRight answers of all, with -n for what the library does not have:");
console.log(["".padEnd(16), ...groups.map((group) => group.padEnd(12)), "hostile"].join(""));
for (const [tool, verdicts] of Object.entries(summary.cases)) {
  const cells = groups.map((group) => {
    const own = Object.entries(verdicts)
      .filter(([title]) => groupOf(title) === group)
      .map(([, verdict]) => verdict);
    const count = (wanted) => own.filter((verdict) => verdict === wanted).length;
    const none = count("none") > 0 ? ` -${count("none")}` : "";
    return (count("none") === own.length ? "-" : `${count("ok")}/${own.length}${none}`).padEnd(12);
  });
  const safe = Object.values(summary.hostile[tool] ?? {});
  const last =
    safe.length > 0 ? `${safe.filter((verdict) => verdict === "ok").length}/${safe.length}` : "-";
  console.log(tool.padEnd(16) + cells.join("") + last);
}
console.log("\nHostile files that did harm:");
for (const [tool, verdicts] of Object.entries(summary.hostile)) {
  for (const [name, verdict] of Object.entries(verdicts)) {
    if (verdict !== "ok") {
      console.log(" ", tool.padEnd(14), name, "->", verdict);
    }
  }
}
console.log("\nTime in ms, the median, one library at a time (! when records are missing):");
const tasks = [...new Set(Object.values(speed).flatMap((times) => Object.keys(times)))].filter(
  (task) => task !== "error",
);
console.log(["".padEnd(16), ...tasks.map((task) => task.padEnd(25))].join(""));
for (const [tool, times] of Object.entries(speed)) {
  const cells = tasks.map((task) => {
    const time = times[task];
    return (time === undefined ? "-" : `${time.median}${time.isComplete ? "" : "!"}`).padEnd(25);
  });
  console.log(tool.padEnd(16) + (times.error ?? cells.join("")));
}
console.log("\nSize in the browser, gzip:");
for (const [name, size] of Object.entries(summary.size)) {
  console.log(" ", name.padEnd(50), kilobytes(size));
}

const PREVIOUS = join(SKILL, "previous.json");
if (existsSync(PREVIOUS)) {
  const before = readJson(PREVIOUS);
  const changes = [];
  const note = (what, from, to) => {
    if (from !== to) {
      changes.push(`${what}: ${from ?? "not compared"} -> ${to ?? "no longer compared"}`);
    }
  };
  for (const name of keysOf(before.versions, versions)) {
    note(name, before.versions[name], versions[name]);
  }
  for (const part of ["cases", "hostile"]) {
    for (const tool of keysOf(before[part], summary[part])) {
      const [old, now] = [before[part][tool], summary[part][tool]];
      for (const title of keysOf(old, now)) {
        note(`${tool}, ${title}`, old?.[title], now?.[title]);
      }
    }
  }
  for (const name of keysOf(before.size, summary.size)) {
    const [old, size] = [before.size[name], summary.size[name]];
    const isClose =
      typeof old === "number" && typeof size === "number" && Math.abs(size / old - 1) <= 0.05;
    if (!isClose) {
      note(`size, ${name}`, kilobytes(old), kilobytes(size));
    }
  }
  console.log(`\nChanged since ${before.date} (${before.ours}), without the speed:`);
  console.log(changes.length > 0 ? changes.map((line) => `  ${line}`).join("\n") : "  nothing");
} else {
  console.log("\nThere is no previous.json, so nothing to compare with.");
}
console.log(`\nEverything is in ${results}`);
if (failed.length > 0) {
  console.log(`FAILED, so not compared: ${failed.join(", ")}`);
  process.exitCode = 1;
}
