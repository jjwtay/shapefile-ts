import { textOf } from "./shared.mjs";

const input = ({ shp, dbf, cpg }) => ({ shp, dbf, cpg: textOf(cpg) });
const flat = (value) => (typeof value[0] === "number" ? [value] : value.flatMap(flat));
const bytesOf = ({ shp, shx, dbf, cpg }) => ({
  shp,
  shx,
  dbf,
  cpg: typeof cpg === "string" ? new TextEncoder().encode(cpg) : cpg,
});

export async function loadWasm() {
  const { init, readShapefile, readShapefileZip, writeShapefile } =
    await import("@crmackey/shapefile-wasm");
  await init();
  return {
    features: async (files) => (await readShapefile(input(files))).features,
    measures: async (files) =>
      (await readShapefile(input(files), { includeM: true })).features.map(({ geometry }) =>
        geometry ? flat(geometry.coordinates).map((position) => position.at(-1)) : [],
      ),
    archive: async (bytes) =>
      (await readShapefileZip(bytes)).map(({ name, geojson }) => ({
        name: name.split("/").at(-1),
        features: geojson.features,
      })),
    write: async (collection) => [bytesOf(await writeShapefile(collection))],
  };
}
