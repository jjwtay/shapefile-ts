import { expect, it } from "vitest";

import { readPrj } from "../src/index.js";

const WKT = 'GEOGCS["GCS_WGS_1984",UNIT["Degree",0.0174532925199433]]';
const bytes = (text: string) => new TextEncoder().encode(text);

it("gives the text of a .prj as it is", () => {
  expect(readPrj(bytes(WKT))).toBe(WKT);
  expect(readPrj(bytes(WKT).buffer)).toBe(WKT);
});

it("leaves out a byte order mark, and space and zeros around the text", () => {
  expect(readPrj(bytes(`\uFEFF${WKT}\r\n\0`))).toBe(WKT);
});

it("reads names that are not in UTF-8 as Windows-1252", () => {
  expect(readPrj(Uint8Array.of(0x22, 0xe9, 0x22))).toBe('"é"');
  expect(readPrj(bytes('"é"'))).toBe('"é"');
});
