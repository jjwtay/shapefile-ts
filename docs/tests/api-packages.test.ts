import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, expectTypeOf, it } from "vitest";

import { API_PACKAGES } from "../scripts/api.ts";
import { ROOT } from "./sample.ts";

/** Whether the package in `packages/<name>` is published: its `package.json` does not say `private`. */
function isPublished(name: string): boolean {
  const manifest: unknown = JSON.parse(
    readFileSync(path.join(ROOT, "packages", name, "package.json"), "utf8"),
  );
  return !(typeof manifest === "object" && manifest !== null && "private" in manifest);
}

describe("API_PACKAGES", () => {
  it("covers every package that is published", () => {
    const directories = readdirSync(path.join(ROOT, "packages")).filter(isPublished);
    expect(API_PACKAGES.map((entry) => entry.dir).toSorted()).toEqual(
      directories.map((name) => `packages/${name}`).toSorted(),
    );
    expect(API_PACKAGES.map((entry) => entry.name)).toEqual([
      "@shapefile-ts/parser",
      "@shapefile-ts/geojson",
      "@shapefile-ts/metadata",
      "@shapefile-ts/zip-adapter-fflate",
      "@shapefile-ts/zip-adapter-jszip",
      "@shapefile-ts/zip-adapter-unzipit",
      "@shapefile-ts/zip-adapter-zip-js",
    ]);
    expectTypeOf(API_PACKAGES).toEqualTypeOf<
      readonly {
        readonly name: string;
        readonly slug: string;
        readonly dir: string;
        readonly categories?: Readonly<Record<string, string>>;
      }[]
    >();
  });

  it("has a page for each of them", () => {
    expect(API_PACKAGES.length).toBeGreaterThan(0);
    const missing = API_PACKAGES.filter(
      ({ slug }) => !existsSync(path.join(ROOT, "docs/packages", `${slug}.md`)),
    );
    expect(missing).toEqual([]);
  });
});
