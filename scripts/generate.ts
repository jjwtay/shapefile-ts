/**
 * Generates the types of FGDC and ISO 19139 from their schemas, and the parsers of all metadata
 * from their types.
 *
 * Run `npm run generate` after changing the types of ArcGIS, `scripts/generate/`
 * or `@xmlez/*`. With `--check` (`npm run generate:check`) nothing is written, and
 * the exit code is 1 when a generated module is out of date.
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { emit } from "./generate/output.ts";
import { generateParserModule } from "./generate/parser-module.ts";
import { generateIsoTypesModule } from "./generate/iso-types-module.ts";
import { FGDC_TYPES, ISO_TYPES, PARSERS } from "./generate/targets.ts";
import { generateTypesModule } from "./generate/types-module.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const check = process.argv.includes("--check");

async function update(file: string, code: string): Promise<boolean> {
  const current = await emit(path.join(root, file), code, check);
  console.log(`${current ? "Up to date" : check ? "Out of date" : "Wrote"}: ${file}`);
  return current;
}

let current = await update(FGDC_TYPES, await generateTypesModule(root));
current = (await update(ISO_TYPES, await generateIsoTypesModule(root))) && current;
// The parsers are generated from the types on disk, which `--check` leaves out of date.
if (current || !check) {
  for (const { types, parser } of PARSERS) {
    current = (await update(parser, generateParserModule(types, parser, root))) && current;
  }
}
if (check && !current) {
  console.error("Run `npm run generate` to update the generated modules.");
  process.exitCode = 1;
}
