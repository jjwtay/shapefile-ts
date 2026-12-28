import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, expect, it } from "vitest";

import { openShapefile } from "../src/index.js";
import { shxOf } from "./support/build-index.js";
import { content, shp } from "./support/build-shp.js";
import { all } from "./support/counted.js";
import { httpRange } from "./support/http-range.js";
import { serveRanges } from "./support/range-server.js";

const SHP = shp(
  1,
  Array.from({ length: 5000 }, (_, i) => content(["int", [1]], ["double", [i, i]])),
);
const handle = serveRanges(
  new Map([
    ["/a.shp", SHP],
    ["/a.shx", shxOf(SHP)],
  ]),
);
const server = createServer((request, response) =>
  handle(request, response, () => response.writeHead(404).end()),
);
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});
afterAll(() => server.close());

it("reads from a server that answers range requests", async () => {
  const open = await openShapefile({
    shp: httpRange(`${base}/a.shp`),
    shx: httpRange(`${base}/a.shx`),
  });
  expect(open.count).toBe(5000);
  expect((await open.record(4000))?.shape).toEqual({ type: "point", x: 3999, y: 3999 });
  expect((await all(open.records({ box: [10, 10, 12, 12] }))).map(({ number }) => number)).toEqual([
    11, 12, 13,
  ]);
});

it("passes on that a file is not there", async () => {
  await expect(openShapefile({ shp: httpRange(`${base}/none.shp`) })).rejects.toThrow(/404/);
});
