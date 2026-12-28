/** Generates the types of FGDC from its schema with `@xmlez/xsd-codegen`. */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { fastXmlParserAdapter } from "@xmlez/adapter-fast-xml-parser";
import { generateTypesFromXsd } from "@xmlez/xsd-codegen";

import { lenientSchemas } from "./lenient-schema.ts";
import { FGDC_SCHEMA } from "./targets.ts";
import { vendoredSchemaPath } from "./vendored-schemas.ts";

/**
 * Two groups that can be repeated become one list for each of their elements.
 * That is right for the positions of `obqlpt`, which have both always. The dates of
 * `attr` are only a pair when each has an end.
 */
const KNOWN_WARNINGS = [`"obqlptType"`, `"attrType"`];

/** The types module. Throws when the schema has something new that cannot be represented exactly. */
export async function generateTypesModule(root: string): Promise<string> {
  const main = vendoredSchemaPath(FGDC_SCHEMA, path.join(root, "schemas"));
  const directory = path.dirname(main);
  const files = await readdir(directory);
  const schemas = lenientSchemas(
    new Map(
      await Promise.all(
        files.map(
          async (file) => [file, await readFile(path.join(directory, file), "utf8")] as const,
        ),
      ),
    ),
  );
  const { code, diagnostics } = await generateTypesFromXsd(FGDC_SCHEMA, {
    adapter: fastXmlParserAdapter,
    load: async (location) => {
      const schema = schemas.get(path.posix.basename(new URL(location).pathname));
      if (schema === undefined) {
        throw new Error(`${location} is not in schemas/`);
      }
      return schema;
    },
  });
  const messages = diagnostics
    .map((diagnostic) => JSON.stringify(diagnostic))
    .filter((text) => !KNOWN_WARNINGS.some((known) => text.includes(known.replaceAll('"', '\\"'))));
  if (messages.length > 0) {
    throw new Error(`${FGDC_SCHEMA} has warnings:\n  ${messages.join("\n  ")}`);
  }
  return code;
}
