export async function loadShpjs() {
  const { default: shp, parseDbf } = await import("shpjs");
  return {
    // Without the .prj, since it converts the positions with it.
    features: async ({ shp: shapes, dbf, cpg }) => (await shp({ shp: shapes, dbf, cpg })).features,
    degrees: async (files) => (await shp(files)).features,
    table: ({ dbf, cpg }) => parseDbf(dbf, cpg),
    archive: async (bytes) =>
      [await shp(bytes)]
        .flat()
        .map(({ fileName, features }) => ({ name: fileName.split("/").at(-1), features })),
  };
}
