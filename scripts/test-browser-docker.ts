/**
 * Runs the browser tests in the image of Playwright, which has all three browsers, for a system
 * that cannot run them itself. Arguments go to Vitest: `-- --project firefox`.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";

/** The arguments of `docker` for the version of Playwright that is installed. */
export function dockerArguments(
  version: string,
  { root, user, more }: { root: string; user: string; more: readonly string[] },
): readonly string[] {
  return [
    "run",
    "--rm",
    "--init",
    "--ipc=host",
    "--network=none",
    "--user",
    user,
    "--env",
    "HOME=/tmp",
    "--volume",
    `${root}:/work`,
    "--workdir",
    "/work",
    `mcr.microsoft.com/playwright:v${version}-noble`,
    "npx",
    "vitest",
    "run",
    "--config",
    "vitest.browser.config.ts",
    ...more,
  ];
}

if (process.argv[1] === import.meta.filename) {
  const root = `${import.meta.dirname}/..`;
  const { version } = JSON.parse(
    readFileSync(`${root}/node_modules/playwright/package.json`, "utf8"),
  ) as { readonly version: string };
  // Files that the container writes, such as caches, belong to who runs this.
  const user = `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`;
  const { status, error } = spawnSync(
    "docker",
    dockerArguments(version, { root, user, more: process.argv.slice(2) }),
    { stdio: "inherit" },
  );
  if (error !== undefined) {
    throw error;
  }
  process.exitCode = status ?? 1;
}
