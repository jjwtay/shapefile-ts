# Contributing

shapefile-ts is an npm workspaces monorepo: every package lives in `packages/*`, and this site lives in `docs/`. The conventions are in [AGENTS.md](https://github.com/jjwtay/shapefile-ts/blob/main/AGENTS.md); in short, changes are test-driven, strictly typed, linted with oxlint and formatted with oxfmt.

## Commands

```sh
npm install
npm test            # vitest: runtime and type-level tests
npm run test:browser # what differs in a browser, in Chromium, Firefox and WebKit
npm run test:gdal    # GDAL reads what is written, with Docker, after a build
npm run typecheck   # tsc --noEmit for every package and the scripts
npm run lint        # oxlint, zero warnings
npm run format      # oxfmt
npm run build       # tsc -> packages/*/dist
npm run docs:build  # the documentation site, into docs/.vitepress/dist
npm run check       # all of the above but test:browser and test:gdal
npm run changeset   # describe a change for the next release
```

The browsers are needed once: `npx playwright install --only-shell chromium firefox webkit`. On a system that Playwright does not support, `npm run test:browser:docker` runs the tests in its image.

`npm run test:gdal` writes the shapefiles of the fixtures again, and fails when GDAL reads something else from them than from the originals, or has a warning.

`.github/workflows/ci.yml` runs all of these on every pull request and on every push to `main`.

## A package that does nothing yet

It is `private`. The change that implements it removes that and its override in `.oxlintrc.json`, adds it to `docs/scripts/api/packages.ts`, and gives it a page in `docs/packages/`. A test checks that every published package is in the API reference.

## Test fixtures

`packages/parser/tests/fixtures/gdal/` has a shapefile of each type that GDAL wrote, and beside it what GDAL reads from it. They are committed, so the tests need no GDAL. `npm run fixtures` makes them again from `scripts/fixtures/sources.ts`, with Docker and a release of GDAL that is pinned in `scripts/fixtures.ts`.

`tests/fixtures/part/` has the `.qix` files that GDAL made, and which records it finds in some boxes.

`tests/fixtures/crs.json` has the WKT of the coordinate systems that `wktOfEpsg` knows, as GDAL writes it. The files in `dbase/` and `sbn/` are of others, since no program here can make them: `tests/fixtures/README.md` has where they are from, and their licenses.

Files that break the rules are made by the tests, with `packages/parser/tests/support/build-shp.ts`.

`packages/metadata/tests/fixtures/` has real metadata of others, with a `README.md` as above. Names of people, addresses and paths are replaced in them. Do the same before you add one.

## Generated code

`npm run generate` writes `packages/metadata/src/generated/`: the types of FGDC from the schema in `schemas/`, those of ISO 19139 from schemas that it downloads once, and the parsers from the types. Those of ArcGIS are written by hand, in `packages/metadata/src/arcgis-types.ts`. `npm run generate:check`, a part of `npm run check`, fails when the generated code is out of date.

## Releasing

All `@shapefile-ts/*` packages share one version, managed with [changesets](https://github.com/changesets/changesets):

```sh
npm run changeset   # describe a change that should be released; commit the file
npm run version     # apply pending changesets: versions, changelogs, lockfile
npm run release     # npm run check, then publish what is not on npm yet
```

Packages are published with only `dist`. In this repository each package's `exports` also has a `@shapefile-ts/source` condition pointing at its TypeScript source, so that tests never need a build; `scripts/source-condition.ts` removes it from `package.json` while a package is packed (`prepack`) and puts it back afterwards (`postpack`).
