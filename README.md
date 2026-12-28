# shapefile-ts

Shapefiles for TypeScript: every file of the set, read and written, in browsers, workers and Node.js.

**Nothing is on npm yet.** So far shapefiles are read, whole, also from zips, and converted to GeoJSON. The [plan](PLAN.md) has what comes and in which order.

```ts
import { toGeoJson } from "@shapefile-ts/geojson";
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const shapefiles = await readShapefiles(bytes, { zip: fflateAdapter });
for (const shapefile of shapefiles) {
  console.log(shapefile.name, shapefile.records.length, toGeoJson(shapefile));
}
```

## Packages

| Package                                                             | What it is for                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`@shapefile-ts/parser`](packages/parser)                           | Reads and writes shapefiles: the .shp, .shx, .dbf, .cpg, .prj and spatial indexes.         |
| [`@shapefile-ts/geojson`](packages/geojson)                         | Converts shapefiles of @shapefile-ts/parser to GeoJSON.                                    |
| [`@shapefile-ts/metadata`](packages/metadata)                       | Reads and writes the XML metadata of shapefiles, such as .shp.xml. It does nothing yet.    |
| [`@shapefile-ts/zip-adapter-fflate`](packages/zip-adapter-fflate)   | Zip adapter for @shapefile-ts/parser backed by fflate: reads and writes zipped shapefiles. |
| [`@shapefile-ts/zip-adapter-jszip`](packages/zip-adapter-jszip)     | Zip adapter for @shapefile-ts/parser backed by JSZip: reads and writes zipped shapefiles.  |
| [`@shapefile-ts/zip-adapter-unzipit`](packages/zip-adapter-unzipit) | Zip adapter for @shapefile-ts/parser backed by unzipit: reads zipped shapefiles.           |
| [`@shapefile-ts/zip-adapter-zip-js`](packages/zip-adapter-zip-js)   | Zip adapter for @shapefile-ts/parser backed by zip.js: reads and writes zipped shapefiles. |

Zip libraries stay outside: the application gives the parser the one it uses, through a `ZipAdapter`. The `zip-adapter-*` packages are ready-made ones.

## Development

```sh
npm install
npm test            # vitest: runtime and type-level tests
npm run typecheck   # tsc --noEmit for every package and the scripts
npm run lint        # oxlint, zero warnings
npm run format      # oxfmt
npm run build       # tsc -> packages/*/dist
npm run docs:build  # the documentation site, into docs/.vitepress/dist
npm run check       # all of the above, as CI runs them
npm run changeset   # describe a change for the next release
```

CI (`.github/workflows/ci.yml`) runs `npm run check` on every pull request and push to `main`. See [AGENTS.md](AGENTS.md) for the conventions and the TDD workflow.

## License

[MIT](LICENSE)
