import { Readable } from "node:stream";

import { textOf } from "./shared.mjs";

/** It does not read the .cpg, but has an option for what is in it. */
const options = ({ cpg }) => (cpg === undefined ? {} : { encoding: textOf(cpg).trim() });

export async function loadShapefile() {
  const { default: shapefile } = await import("shapefile");
  return {
    features: async (files) =>
      (await shapefile.read(files.shp, files.dbf, options(files))).features,
    async table(files) {
      const source = await shapefile.openDbf(files.dbf, options(files));
      const rows = [];
      for (let next = await source.read(); !next.done; next = await source.read()) {
        rows.push(next.value);
      }
      return rows;
    },
    async first({ shp }, count) {
      const source = await shapefile.openShp(Readable.fromWeb(count(shp).stream()));
      const { value } = await source.read();
      await source.cancel();
      return value;
    },
  };
}
