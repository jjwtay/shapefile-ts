/** Generates parse and build functions from types with `@xmlez/xml-docs`. */
import path from "node:path";

import { generate } from "@xmlez/xml-docs";

/** The parser module for the types on disk. Throws when their annotations have errors. */
export function generateParserModule(types: string, parser: string, root: string): string {
  const { code, diagnostics } = generate({
    cwd: root,
    files: [path.join(root, types)],
    outFile: path.join(root, parser),
  });
  if (diagnostics.length > 0) {
    const messages = diagnostics.map(
      ({ file, line, column, message }) => `${file}:${line}:${column} ${message}`,
    );
    throw new Error(`${types} has annotation errors:\n  ${messages.join("\n  ")}`);
  }
  return code;
}
