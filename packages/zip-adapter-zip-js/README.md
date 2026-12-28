# @shapefile-ts/zip-adapter-zip-js

A zip adapter for [`@shapefile-ts/parser`](../parser) backed by [zip.js](https://gildas-lormeau.github.io/zip.js/), to read and write zipped shapefiles.

```sh
npm install @shapefile-ts/parser @shapefile-ts/zip-adapter-zip-js
```

`@zip.js/zip.js` is installed with it.

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { zipJsAdapter } from "@shapefile-ts/zip-adapter-zip-js";

const shapefiles = await readShapefiles(bytes, { zip: zipJsAdapter });
```

`bytes` is the archive as a `Uint8Array` or an `ArrayBuffer`. See [Read whole shapefiles](../parser#read-whole-shapefiles) for what comes back.

zip.js is used as it is configured: call its `configure` to change how it uses web workers. A file is uncompressed when its bytes are asked for.

The other zip adapters are [`@shapefile-ts/zip-adapter-fflate`](../zip-adapter-fflate), [`@shapefile-ts/zip-adapter-jszip`](../zip-adapter-jszip) and [`@shapefile-ts/zip-adapter-unzipit`](../zip-adapter-unzipit). They read the same archives the same way: choose the one whose library your project already has. All but the one for unzipit also write. The adapters of [kml-ts](https://github.com/jjwtay/kml-ts) work too, and these work there.
