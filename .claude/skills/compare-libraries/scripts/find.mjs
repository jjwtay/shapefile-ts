/** Finds packages for shapefiles on npm, and marks those that `libraries.json` does not have. */
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const QUERIES = [
  "shapefile",
  "shapefile parser",
  "shapefile writer",
  "shapefile geojson",
  "geojson to shapefile",
  "keywords:shapefile",
  "keywords:shp",
  "shp dbf",
  "dbf parser",
  "dbase",
];
const RELEVANT = /shape-?files?\b|\bshp|shp(?:js|\b)|\bdbf|dbf\b|dbase|gdal/i;
/** Shopify, React Native and Command & Conquer have an SHP too. */
const OTHER =
  /flipper|shopify|keycloak|sharepoint|command and conquer|file.type|topojson|mailwoman/i;
/** Smaller ones that are not known are only counted. */
const MIN_DOWNLOADS = 300;

const { compared, leftOut } = JSON.parse(
  readFileSync(new URL("../libraries.json", import.meta.url), "utf8"),
);

async function search(query, triesLeft = 4) {
  const url = `https://registry.npmjs.org/-/v1/search?size=60&text=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  if (response.ok) {
    return (await response.json()).objects;
  }
  if (response.status === 429 && triesLeft > 0) {
    await wait(4000);
    return search(query, triesLeft - 1);
  }
  console.log(`SEARCH FAILED for "${query}": ${response.status}`);
  return [];
}

// One after the other: npm refuses many at once.
const found = new Map();
for (const query of QUERIES) {
  for (const entry of await search(query)) {
    found.set(entry.package.name, entry);
  }
}

const statusOf = (name) =>
  name.startsWith("@shapefile-ts/")
    ? "ours"
    : name in compared
      ? "compared"
      : name in leftOut
        ? "left out"
        : "unlisted";

const relevant = [...found.values()]
  .filter(({ package: { name, description = "", keywords = [] } }) => {
    const text = [name, description, ...keywords].join(" ");
    return RELEVANT.test(text) && !OTHER.test(text);
  })
  .toSorted((a, b) => (b.downloads?.monthly ?? 0) - (a.downloads?.monthly ?? 0));
let small = 0;
for (const { package: entry, downloads } of relevant) {
  const { name, version, date = "", description = "" } = entry;
  const monthly = downloads?.monthly ?? 0;
  const isNew = Date.parse(date) > Date.now() - 180 * 86_400_000;
  if (statusOf(name) === "unlisted" && monthly < MIN_DOWNLOADS && !isNew) {
    small += 1;
  } else {
    console.log(
      `${statusOf(name).padEnd(9)} ${String(monthly).padStart(9)}/month  ${name} ${version} ${date.slice(0, 10)}  ${description.slice(0, 90)}`,
    );
  }
}
console.log(
  `\n${small} more that are unlisted, small and without a release in the last half year.`,
);
