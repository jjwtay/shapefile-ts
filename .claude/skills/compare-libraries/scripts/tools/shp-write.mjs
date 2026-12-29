import { setsOfZip } from "./shared.mjs";

export async function loadShpWrite() {
  const { default: shpWrite } = await import("@mapbox/shp-write");
  const types = {
    point: "point",
    polyline: "line",
    polygon: "polygon",
    multipolyline: "lines",
    multipolygon: "polygons",
  };
  return {
    write: async (collection) =>
      setsOfZip(
        await shpWrite.zip(collection, { outputType: "uint8array", compression: "STORE", types }),
      ),
  };
}
