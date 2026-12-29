import { readdirSync, readFileSync } from "node:fs";

import type { XmlNode } from "@xmlez/adapter";
import { saxAdapter } from "@xmlez/adapter-sax";

const FIXTURES = new URL("./fixtures/", import.meta.url);

export interface Fixture {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** The real documents in a folder of the fixtures. */
export function documentsIn(folder: "arcgis" | "fgdc" | "iso"): readonly Fixture[] {
  const directory = new URL(`${folder}/`, FIXTURES);
  return readdirSync(directory).map((name) => ({
    name,
    bytes: readFileSync(new URL(name, directory)),
  }));
}

export function fixture(path: string): Uint8Array {
  return readFileSync(new URL(path, FIXTURES));
}

/** `34.20` and `34.2` are the same number. */
export function withPlainNumbers(line: string): string {
  return line.replace(/ = (-?\d+\.\d+)$/, (_, digits: string) => ` = ${Number(digits)}`);
}

/** One line for each element, attribute and text, with where it is, in an order of its own. */
export function contentOf(xml: string): readonly string[] {
  const lines: string[] = [];
  const visit = (nodes: readonly XmlNode[], path: string): void => {
    for (const node of nodes) {
      if ("#text" in node) {
        const text = String(node["#text"]).trim();
        if (text !== "") {
          lines.push(`${path} = ${text}`);
        }
        continue;
      }
      for (const [key, value] of Object.entries(node)) {
        if (key === ":@") {
          continue;
        }
        const here = `${path}/${key}`;
        lines.push(here);
        for (const [name, text] of Object.entries(node[":@"] ?? {})) {
          lines.push(`${here}/${name} = ${String(text)}`);
        }
        if (Array.isArray(value)) {
          visit(value, here);
        }
      }
    }
  };
  visit(saxAdapter.parse(xml), "");
  return lines.toSorted();
}
