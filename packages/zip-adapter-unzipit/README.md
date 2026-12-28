# @shapefile-ts/zip-adapter-unzipit

A zip adapter for [`@shapefile-ts/parser`](../parser) backed by [unzipit](https://github.com/greggman/unzipit), to read zipped shapefiles.

```sh
npm install @shapefile-ts/parser @shapefile-ts/zip-adapter-unzipit
```

`unzipit` is installed with it.

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { unzipitAdapter } from "@shapefile-ts/zip-adapter-unzipit";

const shapefiles = await readShapefiles(bytes, { zip: unzipitAdapter });
```

`bytes` is the archive as a `Uint8Array` or an `ArrayBuffer`. See [Read whole shapefiles](../parser#read-whole-shapefiles) for what comes back.

unzipit only reads archives, so this adapter has no `write`. It uncompresses a file when its bytes are asked for. Its `setOptions` chooses whether it uses web workers.

The other zip adapters are [`@shapefile-ts/zip-adapter-fflate`](../zip-adapter-fflate), [`@shapefile-ts/zip-adapter-jszip`](../zip-adapter-jszip) and [`@shapefile-ts/zip-adapter-zip-js`](../zip-adapter-zip-js). They read the same archives the same way: choose the one whose library your project already has. All but the one for unzipit also write. The adapters of [kml-ts](https://github.com/jjwtay/kml-ts) work too, and these work there.
