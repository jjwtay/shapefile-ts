import type { WktNode, WktValue } from "../wkt-types.js";
import { reporter } from "./reporter.js";

/** A word, a number, text in quotes, or a sign, with the space before it. */
const TOKEN =
  /\s*(?:([A-Za-z_]\w*)|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![\w.])|"((?:[^"]|"")*)"|([[\](),]))/y;
const CLOSING: Readonly<Record<string, string>> = { "[": "]", "(": ")" };
/** Real ones have less than ten. */
const MAX_DEPTH = 50;

interface Token {
  readonly kind: "word" | "number" | "text" | "sign";
  readonly text: string;
}

function fail(at: number, what: string): never {
  return reporter({}, "prj", at).fail("wrongFormat", `This is no WKT: ${what}`);
}

/** Gives one token after the other, and nothing at the end. */
function tokensOf(text: string) {
  let at = 0;
  const end = text.trimEnd().length;
  const read = (): Token | undefined => {
    if (at >= end) {
      return undefined;
    }
    TOKEN.lastIndex = at;
    const [all, word, number, quoted, sign] = TOKEN.exec(text) ?? fail(at, "it has other signs");
    at += all.length;
    if (word !== undefined) {
      return { kind: "word", text: word };
    }
    if (number !== undefined) {
      return { kind: "number", text: number };
    }
    return quoted === undefined
      ? { kind: "sign", text: sign ?? "" }
      : { kind: "text", text: quoted.replaceAll('""', '"') };
  };
  let next = read();
  return {
    peek: () => next,
    take: (): Token => {
      const token = next ?? fail(at, "it ends too early");
      next = read();
      return token;
    },
    wrong: (what: string): never => fail(at, what),
  };
}

type Tokens = ReturnType<typeof tokensOf>;

function isSign(token: Token | undefined, text: string): boolean {
  return token?.kind === "sign" && token.text === text;
}

function readValue(tokens: Tokens, depth: number): WktValue {
  const { kind, text } = tokens.take();
  switch (kind) {
    case "text":
      return text;
    case "number":
      return Number(text);
    case "word":
      return readRest(tokens, text, depth);
    default:
      return tokens.wrong(`there is a ${text} where a value should be`);
  }
}

/** Reads what is in the brackets after a keyword, if there are any. */
function readRest(tokens: Tokens, keyword: string, depth: number): WktNode {
  const open = tokens.peek();
  const closing = open?.kind === "sign" ? CLOSING[open.text] : undefined;
  if (closing === undefined) {
    return { keyword, values: [] };
  }
  if (depth === MAX_DEPTH) {
    return tokens.wrong("it has too many brackets within brackets");
  }
  const values: WktValue[] = [];
  do {
    tokens.take(); // The bracket, or the comma.
    values.push(readValue(tokens, depth + 1));
  } while (isSign(tokens.peek(), ","));
  return isSign(tokens.take(), closing)
    ? { keyword, values }
    : tokens.wrong("a bracket is missing");
}

/**
 * Reads WKT, the text of a `.prj`, as a tree. Both the first version, which shapefiles
 * have, and the second can be read.
 *
 * @param text - The text, such as `readPrj` gives it.
 * @returns The coordinate system. There are two when ArcGIS put one for the heights
 * after it.
 * @throws A {@link ShapefileError} when it is no WKT.
 *
 * @example
 * ```ts
 * import { parseWkt } from "@shapefile-ts/parser";
 *
 * const [crs] = parseWkt('GEOGCS["GCS_WGS_1984",UNIT["Degree",0.0174532925199433]]');
 * crs?.keyword; // "GEOGCS"
 * crs?.values[1]; // { keyword: "UNIT", values: ["Degree", 0.0174532925199433] }
 * ```
 */
export function parseWkt(text: string): readonly WktNode[] {
  const tokens = tokensOf(text);
  const nodes: WktNode[] = [];
  for (;;) {
    const node = readValue(tokens, 0);
    if (typeof node !== "object" || node.values.length === 0) {
      return tokens.wrong("it does not begin with a keyword and a bracket");
    }
    nodes.push(node);
    if (tokens.peek() === undefined) {
      return nodes;
    }
    if (!isSign(tokens.take(), ",")) {
      return tokens.wrong("there is more after it");
    }
  }
}

/** Keywords whose numbers are codes or counts. */
const WITH_CODES: ReadonlySet<string> = new Set(["AUTHORITY", "ID", "ORDER", "CS"]);

function formatNumber(value: number, keyword: string): string {
  const text = String(value);
  return Number.isInteger(value) && !text.includes("e") && !WITH_CODES.has(keyword.toUpperCase())
    ? `${text}.0`
    : text;
}

function formatNode({ keyword, values }: WktNode): string {
  if (values.length === 0) {
    return keyword;
  }
  const texts = values.map((value) => {
    if (typeof value === "string") {
      return `"${value.replaceAll('"', '""')}"`;
    }
    return typeof value === "number" ? formatNumber(value, keyword) : formatNode(value);
  });
  return `${keyword}[${texts.join(",")}]`;
}

/**
 * Writes a tree as WKT, in one line, as ArcGIS does.
 *
 * @param wkt - What {@link parseWkt} gives, or one coordinate system.
 * @returns The text, for the `prj` of `writeShapefile`.
 *
 * @example
 * ```ts
 * import { formatWkt } from "@shapefile-ts/parser";
 *
 * formatWkt({ keyword: "UNIT", values: ["Meter", 1] }); // UNIT["Meter",1.0]
 * ```
 */
export function formatWkt(wkt: WktNode | readonly WktNode[]): string {
  return ("keyword" in wkt ? [wkt] : wkt).map(formatNode).join(",");
}
