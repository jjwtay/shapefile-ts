/**
 * Runs all cases with one library: `node judge.mjs <library> [part of a title]`. Prints each verdict,
 * and what was given in place of the right answer. Without a title it also writes
 * `results/cases-<library>.json`.
 */
import { writeFileSync } from "node:fs";
import process from "node:process";
import { isDeepStrictEqual } from "node:util";

import { CASES } from "./cases.mjs";
import { LOADERS } from "./tools.mjs";

const plain = (value) =>
  value === undefined
    ? value
    : JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "bigint" ? String(v) : v)));

/** `ok`, `wrong`, `none` when a library does not have it, or `error` when it throws. */
async function judge(tool, { ask, expected, mayRefuse }) {
  let actual;
  try {
    actual = plain(await ask(tool));
  } catch (error) {
    if (error instanceof TypeError && /^tool\.\w+ is not a function/.test(error.message)) {
      return { verdict: "none" };
    }
    const text = String(error?.stack ?? error).slice(0, 300);
    return mayRefuse ? { verdict: "ok" } : { verdict: "error", actual: text };
  }
  return isDeepStrictEqual(actual, plain(expected))
    ? { verdict: "ok" }
    : {
        verdict: "wrong",
        actual: `${JSON.stringify(actual)?.slice(0, 400)}\n    right: ${JSON.stringify(expected).slice(0, 400)}`,
      };
}

const [, , name, only] = process.argv;
const { log } = console;
for (const method of ["log", "warn", "error", "info"]) {
  console[method] = () => {};
}
const tool = await LOADERS[name]();
const verdicts = {};
for (const [group, cases] of Object.entries(CASES)) {
  for (const [title, one] of Object.entries(cases)) {
    const label = `${group}: ${title}`;
    if (only === undefined || label.includes(only)) {
      const { verdict, actual } = await judge(tool, one);
      verdicts[label] = verdict;
      log(`${verdict.padEnd(6)} ${label}${actual === undefined ? "" : `\n    ${actual}`}`);
    }
  }
}
if (only === undefined) {
  writeFileSync(`results/cases-${name}.json`, JSON.stringify(verdicts));
}
process.exit(0);
