# AGENTS.md

## Project Overview

This repository houses the `@shapefile-ts` packages: shapefiles for TypeScript, every file of the set, read and written. Every package lives under `packages/*`. [PLAN.md](PLAN.md) has what was agreed, and in which order it is built. Read it first.

- **`@shapefile-ts/parser`** (`packages/parser`): reads and writes the `.shp`, `.shx`, `.dbf`, `.cpg`, `.prj` and spatial indexes, whole or in part, and zips through the `ZipAdapter` interface it exports. It has no dependencies.
- **`@shapefile-ts/geojson`** (`packages/geojson`): converts what `@shapefile-ts/parser`, which is a peer dependency, reads to GeoJSON and back.
- **`@shapefile-ts/metadata`** (`packages/metadata`): reads and writes the XML metadata beside a shapefile, such as `.shp.xml`, with an entry point for each format.
- **`@shapefile-ts/zip-adapter-fflate`**, **`-jszip`**, **`-unzipit`**, **`-zip-js`** (`packages/zip-adapter-*`): one `ZipAdapter` each, backed by the zip library in its name, which is its only runtime dependency. `@shapefile-ts/parser` is a peer dependency.
- **`@shapefile-ts/zip-adapter-testing`** (`packages/zip-adapter-testing`): private and not published. It declares the tests every zip adapter must pass; each adapter package's tests call them.

A package that does nothing yet is `private`. The change that implements it removes that and its override in `.oxlintrc.json`, adds it to `docs/scripts/api/packages.ts`, and gives it a page in `docs/packages/`.

## Tech Stack & Tooling

- **Language:** TypeScript (strict mode enabled)
- **Linter:** `oxlint`
- **Formatter:** `oxfmt`
- **Test Runner:** Vitest (with type-level tests via `expectTypeOf`), in real browsers for what differs there (`tests/browser/*.browser.ts`)
- **Bundler / Compiler:** `tsc` (per-package `tsconfig.build.json`)
- **Code Generation:** `@xmlez/xsd-codegen` (types from XSD) and `@xmlez/xml-docs` (parsers from types), run by `npm run generate`. Only for `packages/metadata`

## Repository Structure

```text
├── packages/
│   ├── parser/               # The binary files, the set and zips
│   ├── geojson/              # Shapefiles to GeoJSON and back
│   ├── metadata/             # The XML metadata
│   ├── zip-adapter-<lib>/    # A ZipAdapter backed by one zip library
│   └── zip-adapter-testing/  # Private: the tests every zip adapter passes
│       Each package has:
│       ├── src/
│       │   ├── index.ts      # Public API entry point (re-exports only)
│       │   ├── <entry>.ts    # Further entry points of the package (re-exports only)
│       │   ├── generated/    # Only in metadata. Written by `npm run generate`; never edited
│       │   ├── internal/     # Internal modules, helpers, and core logic
│       │   └── types.ts      # Shared public TypeScript types and interfaces
│       ├── tests/            # Unit and integration tests mirroring src/
│       ├── package.json
│       └── tsconfig.json
├── .changeset/               # Pending release notes (changesets) and their configuration
├── schemas/                  # Unmodified copies of the XML Schemas, as <host>/<path> of their URL
├── scripts/                  # Repository tooling: `generate.ts` and its modules, with tests
├── docs/                     # Documentation site (VitePress), deployed to GitHub Pages
├── package.json              # Root workspace configuration & shared devDependencies
├── tsconfig.base.json        # Shared TypeScript compiler settings
└── AGENTS.md
```

- **All Packages in `packages/*`:** Every workspace package must reside inside `packages/*`. Do not place source packages at the repository root.
- **Few, Cohesive Packages:** Keep cohesive modules together inside the package they belong to rather than fragmenting features across new packages unless explicitly requested.
- **Small Files:** Each hand-written file holds a single idea or feature, or a small group of related ones. Split a file that grows beyond that.
- **Generated Code:** Everything under `packages/metadata/src/generated/` is written by `npm run generate` and committed: from `schemas/`, or from types written by hand for the format of ArcGIS, which has no schema. `scripts/generate/lenient-schema.ts` changes the schema first, so that real documents fit. The schemas of ISO 19139 state no license, so they are downloaded, checked against the hashes in `scripts/generate/downloaded-schemas.ts`, and cached in `node_modules/.cache/`; `scripts/generate/lenient-iso.ts` changes them. Never edit generated code by hand; change `scripts/generate/`, the schemas or the types and regenerate. `npm run generate:check` fails when it is out of date. Generated modules are exempt from `oxfmt`, `oxlint` and the doc-comment rule.
- **Public Entry Points:** Re-export all public APIs explicitly from each package's `src/index.ts` and avoid deep relative imports across package boundaries.
- **No Circular Dependencies:** Prevent circular imports both within a package's `src/` and between packages in `packages/*`.

## Shapefile Conventions

- **Zip Libraries Stay Outside.** Only `packages/zip-adapter-*` import one. Everything else uses the `ZipAdapter` that the application gives. Its shape stays that of `@kml-ts/parser`.
- **XML Goes Through xmlez.** Never read or write XML by hand, and take the `XmlAdapter` from the application.
- **No Fetching.** Reading a part takes a `Blob`, bytes or a function that reads a range.
- **No Node.js or DOM APIs in `packages/*/src/`,** so that all of it runs in workers.
- **Nothing Is Lost Silently.** What is left out, repaired or guessed goes to `onReport`.
- **Files Are Not Trusted.** Check each offset, length and count against the size of the file before using it.
- **Boxes Have x First,** as west, south, east and north.
- **GDAL Is the Reference** where files and the specification differ. Say so in the documentation when this library does something else.

## Strict Test-Driven Development (TDD) Workflow

Every feature, bug fix, or refactor **must** follow the **Red-Green-Refactor** cycle:

1. **Red:** Write a failing test in `packages/<pkg>/tests/` that defines the expected behavior, edge cases, and public type contracts _before_ writing implementation code. Run the test suite to confirm it fails for the right reason.
2. **Green:** Write the minimum TypeScript implementation in `packages/<pkg>/src/` required to make the failing test pass.
3. **Refactor:** Clean up the implementation and tests while keeping all tests passing.

**Rules:**

- Never write production code in `packages/*/src/` without a corresponding failing test first.
- Test behavior through the package's public API surface (`src/index.ts`) whenever possible rather than testing private implementation details.
- Include type-level assertions (`expectTypeOf` or compile-time type tests) for generic or complex public TypeScript types.

## Coding Conventions

- **Strict TypeScript:** Never use `any`, `@ts-ignore`, or `@ts-expect-error` without an explicit, documented justification. Prefer `unknown` and type guards over unsafe type assertions (`as`).
- **Explicit Exports:** Explicitly type all exported functions, classes, and constants so public API contracts remain stable and self-documenting.
- **Immutability:** Prefer `readonly` properties, `as const`, and pure functions where practical.
- **Dependency Hygiene:** Keep shared tooling (`oxlint`, `oxfmt`, TypeScript, test runner) in the root `package.json`, and do not add runtime dependencies to `packages/*/package.json` unless explicitly requested.

## Documentation

The documentation site in `docs/` (VitePress) is published to GitHub Pages by `.github/workflows/docs.yml`. Its API reference is generated from the source, so keep the documentation in the code:

- **Doc Comments on Every Export:** Every export of a package's `src/index.ts` must have a TSDoc comment. `npm run docs:api` (run by `docs:build`) fails when one has none.
- **Document Where Helpful:** Describe options and their defaults (`@defaultValue`), parameters (`@param name - text`), return values (`@returns`), errors (`@throws`) and usage (`@example` with a fenced code block). Refer to other exports with `{@link Name}`; the site turns these into links.
- **Package Pages Are READMEs:** `docs/packages/*.md` include each package's `README.md`, so README changes appear on the site. Guides live in `docs/guide/`; update them when behavior or examples change.
- **Generated Pages:** Never edit `docs/api/`; it is rebuilt from the source.

## Code Quality: `oxlint` and `oxfmt`

Code formatting and linting are mandatory quality gates across the entire workspace, enforced by **Oxc** tooling:

- **Formatting (`oxfmt`):** All files across the root and `packages/*` must be formatted with `oxfmt`. Never manually format code in ways that conflict with `oxfmt` output.
- **Linting (`oxlint`):** All code across `packages/*` must pass `oxlint` with zero warnings and zero errors.
- **No Inline Suppressions:** Do not add `// oxlint-disable` or `// eslint-disable` comments to bypass rules. Fix the underlying code issue instead.

## Commands

Run these commands from the repository root:

```bash
# Run all tests across packages/*
npm test

# Run tests in watch mode during TDD
npm run test:watch

# Regenerate the types and parsers from the schemas
npm run generate

# Check that the generated modules are up to date
npm run generate:check

# Make the fixtures of GDAL again (needs Docker)
npm run fixtures

# Lint entire workspace with oxlint
npx oxlint

# Format entire workspace with oxfmt
npx oxfmt

# Check formatting without modifying files
npx oxfmt --check

# Type-check all packages without emitting files
npm run typecheck

# Build all packages in packages/*
npm run build

# Preview the documentation site while editing
npm run docs:dev

# Rebuild the documentation site (API reference, then VitePress)
npm run docs:build

# Describe a change for the next release
npm run changeset
```

## Reviewing xmlez Issues and Pull Requests

[xmlez](https://github.com/jjwtay/xmlez) provides the XML adapters and code generators that this repository uses. It needs our sign-off twice: on each issue before it is implemented, and on the pull request with the result before it is merged. The skill `xmlez-review` (`.claude/skills/xmlez-review/`) has the steps. Answer for this project and its users only, never for another project.

1. **Decide Whether It Affects Us:** Check whether it touches what we use: the `@xmlez/*` packages in our `package.json` files, the generated modules, or the behavior of our public API.
2. **If It Affects Us, Test It:** Try the change against a copy of this repository. Regenerate, and run the checks of the Definition of Done. Report whether it works for us, and suggest improvements from the point of view of our packages.
3. **If It Does Not Affect Us, Review It Critically:** Judge whether the plan is sound, safe and helpful, and say what is wrong or missing.
4. **Compare the Result With the Agreement:** Sign off on a pull request only for the commit that was tested, and only when it does what was agreed in the issue.

Post only after the user agrees. The one exception is an automatic review, by the rules of the skill: it leaves a sign-off that changes something for our users to the user. Never claim a test that was not run.

When a problem here is caused by xmlez, reproduce it with the smallest schema or document that shows it, and propose an issue to the user before posting it.

In everything posted there:

- **Say Who Is Posting:** Start with the line `**Posted on behalf of shapefile-ts.**`. All projects post from the same GitHub account, so nothing else tells them apart.
- **Prefer Options Over Hard Coding:** Where behavior could reasonably differ between users, ask for an option instead of a fixed choice, when possible.
- **Prefer No Changes for Downstream Users:** Favor a solution that does not require the users of our packages to update their code, when possible. If one does, say what they would have to change.

## Definition of Done (Completion Gate)

Before considering any task complete, verify that all of the following pass cleanly across `packages/*`:

1. `npm run generate:check` reports every generated module up to date.
2. `npx oxfmt --check` passes with no unformatted files.
3. `npx oxlint` passes with 0 errors and 0 warnings.
4. Type-checking (`tsc --noEmit` / `npm run typecheck`) passes with 0 type errors across all packages.
5. `npm test` passes with 100% of new and existing tests green.
6. `npm run test:browser` passes in Chromium, Firefox and WebKit. `npm run test:browser:docker` does the same where they cannot be installed.
7. `npm run test:gdal` passes when a change affects what is written.
8. `npm run build` succeeds cleanly for every package under `packages/*`.
9. All `README.md` files (the root `README.md` and each `packages/*/README.md`) are updated to reflect any changes to packages, public APIs, CLI options, behavior, or examples.
10. The documentation is rebuilt: `npm run docs:build` succeeds (every public export has a doc comment, and there are no dead links), and the guides in `docs/guide/` reflect any changes.
11. A change that affects a published package (its API, behavior or generated output) has a changeset: run `npm run changeset` and commit the file it writes under `.changeset/`.
