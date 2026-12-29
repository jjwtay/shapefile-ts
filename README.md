<h1 align="center">
  <!-- One image with its own background: a <picture> follows the color scheme of the system, which can differ from the theme of GitHub. -->
  <img src="docs/public/logo-banner.svg" alt="shapefile-ts" height="120">
</h1>

Shapefiles for TypeScript, in browsers, workers and Node.js.

Shapefiles are read, whole or only a part of a large one, also from zips, written, and converted to and from GeoJSON. Their metadata is read and written too. The [plan](PLAN.md) has what comes and in which order.

```sh
npm install @shapefile-ts/parser @shapefile-ts/geojson @shapefile-ts/zip-adapter-fflate
```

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

| Package                                                             | What it is for                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@shapefile-ts/parser`](packages/parser)                           | Reads and writes shapefiles, whole or in part: the shapes, attributes and coordinate system. |
| [`@shapefile-ts/geojson`](packages/geojson)                         | Converts shapefiles of @shapefile-ts/parser to GeoJSON, and GeoJSON to shapefiles.           |
| [`@shapefile-ts/metadata`](packages/metadata)                       | Reads and writes the XML metadata of shapefiles, such as .shp.xml.                           |
| [`@shapefile-ts/zip-adapter-fflate`](packages/zip-adapter-fflate)   | Zip adapter for @shapefile-ts/parser backed by fflate: reads and writes zipped shapefiles.   |
| [`@shapefile-ts/zip-adapter-jszip`](packages/zip-adapter-jszip)     | Zip adapter for @shapefile-ts/parser backed by JSZip: reads and writes zipped shapefiles.    |
| [`@shapefile-ts/zip-adapter-unzipit`](packages/zip-adapter-unzipit) | Zip adapter for @shapefile-ts/parser backed by unzipit: reads zipped shapefiles.             |
| [`@shapefile-ts/zip-adapter-zip-js`](packages/zip-adapter-zip-js)   | Zip adapter for @shapefile-ts/parser backed by zip.js: reads and writes zipped shapefiles.   |

Zip libraries stay outside: the application gives the parser the one it uses, through a `ZipAdapter`. The `zip-adapter-*` packages are ready-made ones.

## Development

```sh
npm install
npm test            # vitest: runtime and type-level tests
npm run test:browser # what differs in a browser (test:browser:docker where it has no browsers)
npm run test:gdal    # GDAL reads what is written, with Docker, after a build
npm run typecheck   # tsc --noEmit for every package and the scripts
npm run lint        # oxlint, zero warnings
npm run format      # oxfmt
npm run build       # tsc -> packages/*/dist
npm run docs:build  # the documentation site, into docs/.vitepress/dist
npm run check       # all of the above but test:browser and test:gdal
npm run changeset   # describe a change for the next release
```

CI (`.github/workflows/ci.yml`) runs `npm run check` on every pull request and push to `main`. See [AGENTS.md](AGENTS.md) for the conventions and the TDD workflow.

## License

[MIT](LICENSE)
