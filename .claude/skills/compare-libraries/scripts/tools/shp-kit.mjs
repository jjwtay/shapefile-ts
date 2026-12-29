import { bufferOf } from "./shared.mjs";

const TYPES = {
  Point: "Point",
  MultiPoint: "MultiPoint",
  LineString: "PolyLine",
  MultiLineString: "PolyLine",
  Polygon: "Polygon",
  MultiPolygon: "Polygon",
};

export async function loadShpKit() {
  const { shpRead, shpReadZip, shpWrite } = await import("shp-kit");
  return {
    // Without the .prj, since it converts the positions with it.
    features: async ({ shp, dbf }) =>
      (await shpRead(bufferOf(shp), {}, dbf && bufferOf(dbf))).features,
    degrees: async ({ shp, dbf, prj }) =>
      (await shpRead(bufferOf(shp), {}, bufferOf(dbf), new TextDecoder().decode(prj))).features,
    archive: async (bytes) => [
      { name: undefined, features: (await shpReadZip(new Blob([bytes]))).features },
    ],
    async write(collection, { type, hasZ }) {
      const { shp, shx, dbf } = await shpWrite(collection, `${TYPES[type]}${hasZ ? "Z" : ""}`);
      return [{ shp, shx, dbf }].map((files) =>
        Object.fromEntries(
          Object.entries(files).map(([name, content]) => [
            name,
            new Uint8Array(content.buffer ?? content),
          ]),
        ),
      );
    },
  };
}
