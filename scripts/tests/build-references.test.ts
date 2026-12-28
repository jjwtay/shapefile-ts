import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

it("builds every package that has a build", () => {
  const config = readFileSync(`${root}tsconfig.build.json`, "utf8");
  const referenced = [...config.matchAll(/"path": "([^"]+)"/g)].map((match) => match[1]);
  const present = globSync("packages/*/tsconfig.build.json", { cwd: root });
  expect(present.length).toBeGreaterThan(0);
  expect(referenced.toSorted()).toEqual(present.toSorted());
});
