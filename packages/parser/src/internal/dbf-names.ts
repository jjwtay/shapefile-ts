import type { RenamedField } from "../write-types.js";
import { platformDecoder, encodeText } from "./text.js";
import type { Reporter } from "./reporter.js";
import { utf8End } from "./utf8.js";

/** The header has 11 bytes for a name, and the last one is a zero. */
const NAME_BYTES = 10;

/** The text without what is after `most` bytes in UTF-8. Never cut within a character. */
export function cutText(bytes: Uint8Array, most: number): Uint8Array {
  return bytes.length <= most ? bytes : bytes.subarray(0, utf8End(bytes, 0, most));
}

/** The name with at most `most` bytes. */
function shortened(name: string, most: number): string {
  const bytes = cutText(encodeText(name), most);
  return platformDecoder("utf-8")?.decode(bytes) ?? name.slice(0, most);
}

/**
 * Names for the file: of at most 10 bytes, and all different, also for programs
 * that do not tell upper from lower case.
 */
export function namesInFile(
  names: readonly string[],
  { report }: Reporter,
): { readonly names: readonly string[]; readonly renamed: readonly RenamedField[] } {
  const taken = new Set<string>();
  const renamed: RenamedField[] = [];
  const written = names.map((from) => {
    const zero = from.indexOf("\0");
    const base = shortened(zero === -1 ? from : from.slice(0, zero), NAME_BYTES) || "FIELD";
    let to = base;
    for (let i = 1; taken.has(to.toLowerCase()); i += 1) {
      const suffix = `_${i}`;
      to = shortened(base, NAME_BYTES - suffix.length) + suffix;
    }
    taken.add(to.toLowerCase());
    if (to !== from) {
      renamed.push({ from, to });
      report("renamedField", `The field ${from} is written as ${to}`);
    }
    return to;
  });
  return { names: written, renamed };
}
