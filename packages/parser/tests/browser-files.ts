/** The files that the browser tests ask for, under `/ranges/`. */
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { unzipSync } from "fflate";
import type { Plugin } from "vitest/config";

import { serveRanges } from "./support/range-server.ts";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const zip = fileURLToPath(
  new URL(
    "../../zip-adapter-testing/fixtures/ne_110m_populated_places_simple.zip",
    import.meta.url,
  ),
);

/** A plugin of Vite that serves them, and answers range requests. */
export function browserFiles(): Plugin {
  const archive = readFileSync(zip);
  const files = new Map<string, Uint8Array>([
    [`/ranges/${path.basename(zip)}`, archive],
    ...Object.entries(unzipSync(archive)).map(
      ([name, bytes]) => [`/ranges/${name}`, bytes] as const,
    ),
    ...globSync("{dbf,part}/*.{dbf,qix}", { cwd: fixtures }).map(
      (file) =>
        [`/ranges/${path.basename(file)}`, readFileSync(path.join(fixtures, file))] as const,
    ),
  ]);
  return {
    name: "browser-files",
    configureServer: ({ middlewares }) => {
      middlewares.use(serveRanges(files));
    },
  };
}
