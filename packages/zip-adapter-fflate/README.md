# @shapefile-ts/zip-adapter-fflate

A zip adapter for [`@shapefile-ts/parser`](../parser) backed by [fflate](https://github.com/101arrowz/fflate), to read and write zipped shapefiles.

```sh
npm install @shapefile-ts/parser @shapefile-ts/zip-adapter-fflate
```

`fflate` is installed with it.

```ts
import { readShapefiles } from "@shapefile-ts/parser";
import { fflateAdapter } from "@shapefile-ts/zip-adapter-fflate";

const shapefiles = await readShapefiles(bytes, { zip: fflateAdapter });
```

`bytes` is the archive as a `Uint8Array` or an `ArrayBuffer`. See [Read whole shapefiles](../parser#read-whole-shapefiles) for what comes back.

fflate is the smallest of the four. This adapter compresses and uncompresses on the calling thread: when reading, one file at a time, as the bytes of each are asked for. Like JSZip it takes the files to write by name, so a file whose name is a whole number, such as `2024`, is written before the others.

The other zip adapters are [`@shapefile-ts/zip-adapter-jszip`](../zip-adapter-jszip), [`@shapefile-ts/zip-adapter-unzipit`](../zip-adapter-unzipit) and [`@shapefile-ts/zip-adapter-zip-js`](../zip-adapter-zip-js). They read the same archives the same way: choose the one whose library your project already has. All but the one for unzipit also write. The adapters of [kml-ts](https://github.com/jjwtay/kml-ts) work too, and these work there.
