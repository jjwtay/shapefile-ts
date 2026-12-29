import { bufferOf } from "./shared.mjs";

const core = { worker: false };
const flat = (value) => (typeof value[0] === "number" ? [value] : value.flatMap(flat));

export async function loadLoaders() {
  const { load, parse, parseInBatches } = await import("@loaders.gl/core");
  const { DBFLoader, SHPLoader, ShapefileLoader } =
    await import("@loaders.gl/geospatial/shapefile/bundled");

  /** It finds the other files by the URL of the first. */
  const read = async (files, gis = {}) => {
    const fetch = async (url) => {
      const bytes = files[String(url).split(".").at(-1)];
      const response = new Response(bytes ?? null, { status: bytes === undefined ? 404 : 200 });
      // A response that was not fetched has no URL of its own.
      return Object.defineProperty(response, "url", { value: String(url) });
    };
    const options = { core: { ...core, fetch }, gis, shapefile: { shape: "geojson-table" } };
    return (await load("http://localhost/a.shp", ShapefileLoader, options)).features;
  };
  return {
    features: (files) => read(files),
    degrees: (files) => read(files, { reproject: true }),
    async measures(files) {
      const hasZ = [11, 13, 15, 18].includes(files.shp[32]);
      return (await read(files)).map(({ geometry }) =>
        geometry ? flat(geometry.coordinates).map((position) => position[hasZ ? 3 : 2]) : [],
      );
    },
    async table({ dbf, cpg }) {
      const encoding = cpg === undefined ? {} : { encoding: new TextDecoder().decode(cpg).trim() };
      const options = { core, dbf: { ...encoding, shape: "object-row-table" } };
      const result = await parse(bufferOf(dbf), DBFLoader, options);
      return result.data ?? result;
    },
    async first({ shp }, count) {
      const batches = await parseInBatches(count(shp).stream(), SHPLoader, { core });
      for await (const batch of batches) {
        // Batches of Apache Arrow. The first one can be about the file only.
        if (batch.numRows > 0) {
          return batch;
        }
      }
      return undefined;
    },
  };
}
