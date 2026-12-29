const ranges = ({ shp, shx, dbf, cpg }, count) => ({
  shp: count(shp).range,
  shx: count(shx).range,
  dbf: count(dbf).range,
  cpg,
});

/** Our own packages, with their defaults. */
export async function loadOurs() {
  const { openShapefile, readDbf, readShapefile, readShapefiles, writeShapefile } =
    await import("@shapefile-ts/parser");
  const { fromGeoJson, toGeoJson } = await import("@shapefile-ts/geojson");
  const { fflateAdapter } = await import("@shapefile-ts/zip-adapter-fflate");
  // A record that cannot be read is an error by default: `report` gives the others.
  const lenient = { errors: "report" };
  return {
    features: (files) => toGeoJson(readShapefile(files, lenient)).features,
    measures: (files) =>
      readShapefile(files).records.map(({ shape }) =>
        shape === null || shape.m === undefined
          ? []
          : typeof shape.m === "number"
            ? [shape.m]
            : [...shape.m],
      ),
    table: ({ dbf, ...files }) => readDbf(dbf, files).records.map(({ attributes }) => attributes),
    archive: async (bytes) =>
      (await readShapefiles(bytes, { zip: fflateAdapter })).map((shapefile) => ({
        name: shapefile.name,
        features: toGeoJson(shapefile).features,
      })),
    tells(files) {
      const reports = [];
      readShapefile(files, { ...lenient, onReport: (report) => reports.push(report) });
      return reports.length > 0;
    },
    async first(files, count) {
      const shapefile = await openShapefile(ranges(files, count));
      for await (const record of shapefile.records()) {
        return record;
      }
      return undefined;
    },
    record: async (files, number, count) =>
      (await (await openShapefile(ranges(files, count))).record(number))?.number,
    async box(files, box, count) {
      const numbers = [];
      const { sbn } = files;
      const shapefile = await openShapefile({ ...ranges(files, count), sbn: count(sbn).range });
      for await (const { number } of shapefile.records({ box })) {
        numbers.push(number);
      }
      return numbers;
    },
    write: (collection) =>
      fromGeoJson(collection, { path: "a" }).map((shapefile) => writeShapefile(shapefile).files),
    records: (files) => readShapefile(files).records,
  };
}
