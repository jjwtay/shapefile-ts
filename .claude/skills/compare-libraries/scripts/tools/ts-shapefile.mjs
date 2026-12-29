import { bufferOf } from "./shared.mjs";

const rowsOf = (reader) =>
  Array.from({ length: reader.recordCount }, (_, i) => {
    const values = reader.readRecord(i);
    return Object.fromEntries(reader.fields.map(({ name }, j) => [name, values[j]]));
  });

export async function loadTsShapefile() {
  const { DbfReader, ShapeFeatureReader, ShapeReader } = await import("ts-shapefile");
  return {
    async features({ shp, shx, dbf, cpg }) {
      if (dbf === undefined) {
        const reader = await ShapeReader.fromArrayBuffer(bufferOf(shp), bufferOf(shx));
        return Array.from({ length: reader.recordCount }, (_, i) => ({
          type: "Feature",
          properties: {},
          geometry: reader.readGeom(i)?.toGeoJson() ?? null,
        }));
      }
      const reader = await ShapeFeatureReader.fromArrayBuffers(
        ...[shp, shx, dbf, cpg].map(bufferOf),
      );
      return reader.readFeatureCollection().toGeoJson().features;
    },
    async measures({ shp, shx }) {
      const reader = await ShapeReader.fromArrayBuffer(bufferOf(shp), bufferOf(shx));
      return Array.from({ length: reader.recordCount }, (_, i) =>
        // Its geometries have M, and WKT is the form that has it for every kind.
        [...(reader.readGeom(i)?.toWkt() ?? "").matchAll(/[-\d.e]+(?=[,)])/g)].map(Number),
      );
    },
    table: async ({ dbf, cpg }) =>
      rowsOf(await DbfReader.fromArrayBuffer(bufferOf(dbf), bufferOf(cpg))),
  };
}
