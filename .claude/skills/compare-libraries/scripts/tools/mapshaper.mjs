import { setsOf } from "./shared.mjs";

const inputOf = (files) =>
  Object.fromEntries(
    Object.entries(files)
      .filter(([, bytes]) => bytes !== undefined)
      .map(([extension, bytes]) => [`a.${extension}`, Buffer.from(bytes)]),
  );
const json = (content) =>
  JSON.parse(typeof content === "string" ? content : new TextDecoder().decode(content));

export async function loadMapshaper() {
  const { default: mapshaper } = await import("mapshaper");
  return {
    async features(files) {
      const { "out.json": out } = await mapshaper.applyCommands(
        "-i a.shp -o out.json format=geojson",
        inputOf(files),
      );
      const { features, geometries } = json(out);
      return (
        features ?? geometries.map((geometry) => ({ type: "Feature", properties: {}, geometry }))
      );
    },
    async degrees(files) {
      const command = "-i a.shp -proj wgs84 -o out.json format=geojson";
      return json((await mapshaper.applyCommands(command, inputOf(files)))["out.json"]).features;
    },
    async table({ dbf, cpg }) {
      const { "out.json": out } = await mapshaper.applyCommands(
        "-i a.dbf -o out.json format=json",
        inputOf({ dbf, cpg }),
      );
      return json(out);
    },
    async archive(bytes) {
      const output = await mapshaper.applyCommands("-i a.zip -o format=geojson", {
        "a.zip": Buffer.from(bytes),
      });
      return Object.entries(output).map(([path, content]) => ({
        name: path.replace(/\.\w+$/, ""),
        features: json(content).features,
      }));
    },
    async write(collection) {
      const output = await mapshaper.applyCommands("-i a.json -o format=shapefile", {
        "a.json": JSON.stringify(collection),
      });
      return setsOf(output);
    },
  };
}
