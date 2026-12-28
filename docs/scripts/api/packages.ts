/** Which packages the site documents, and where their source is linked. */
import type { ApiPackageEntry } from "./model.ts";

/** The packages the site documents, in sidebar order: every package that is published.*/
export const API_PACKAGES: readonly ApiPackageEntry[] = [
  { name: "@shapefile-ts/parser", slug: "parser", dir: "packages/parser" },
  { name: "@shapefile-ts/geojson", slug: "geojson", dir: "packages/geojson" },
  { name: "@shapefile-ts/metadata", slug: "metadata", dir: "packages/metadata" },
  {
    name: "@shapefile-ts/zip-adapter-fflate",
    slug: "zip-adapter-fflate",
    dir: "packages/zip-adapter-fflate",
  },
  {
    name: "@shapefile-ts/zip-adapter-jszip",
    slug: "zip-adapter-jszip",
    dir: "packages/zip-adapter-jszip",
  },
  {
    name: "@shapefile-ts/zip-adapter-unzipit",
    slug: "zip-adapter-unzipit",
    dir: "packages/zip-adapter-unzipit",
  },
  {
    name: "@shapefile-ts/zip-adapter-zip-js",
    slug: "zip-adapter-zip-js",
    dir: "packages/zip-adapter-zip-js",
  },
];

/** The repository the site links to. */
export const REPOSITORY = "https://github.com/jjwtay/shapefile-ts";
