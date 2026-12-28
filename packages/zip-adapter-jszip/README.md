# @shapefile-ts/zip-adapter-jszip

A zip adapter for [`@shapefile-ts/parser`](../parser) backed by [JSZip](https://stuk.github.io/jszip/), to read and write zipped shapefiles.

```sh
npm install @shapefile-ts/parser @shapefile-ts/zip-adapter-jszip
```

`jszip` is installed with it.

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { jszipAdapter } from "@shapefile-ts/zip-adapter-jszip";

const shapefiles = await readShapefiles(bytes, { zip: jszipAdapter });
```

`bytes` is the archive as a `Uint8Array` or an `ArrayBuffer`. See [Read whole shapefiles](../parser#read-whole-shapefiles) for what comes back.

JSZip reads the whole table of contents when the archive is opened, and uncompresses a file when its bytes are asked for. It keeps files by name, so a file whose name is a whole number, such as `2024`, is listed and written before the others.

The other zip adapters are [`@shapefile-ts/zip-adapter-fflate`](../zip-adapter-fflate), [`@shapefile-ts/zip-adapter-unzipit`](../zip-adapter-unzipit) and [`@shapefile-ts/zip-adapter-zip-js`](../zip-adapter-zip-js). They read the same archives the same way: choose the one whose library your project already has. All but the one for unzipit also write. The adapters of [kml-ts](https://github.com/jjwtay/kml-ts) work too, and these work there.
