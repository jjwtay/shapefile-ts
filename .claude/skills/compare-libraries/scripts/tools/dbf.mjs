/** The libraries that only read tables. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { textOf } from "./shared.mjs";

export async function loadDbfFile() {
  const { DBFFile } = await import("dbffile");
  const directory = mkdtempSync(join(tmpdir(), "compare-dbf-"));
  let number = 0;
  return {
    // It only takes a path. The encoding is an option, for iconv-lite, and it reads no .cpg.
    async table({ dbf, dbt, fpt, cpg }) {
      number += 1;
      const path = join(directory, `t${number}`);
      writeFileSync(`${path}.dbf`, dbf);
      for (const [extension, bytes] of Object.entries({ dbt, fpt })) {
        if (bytes !== undefined) {
          writeFileSync(`${path}.${extension}`, bytes);
        }
      }
      const encoding = cpg === undefined ? undefined : { encoding: textOf(cpg).trim() };
      const file = await DBFFile.open(`${path}.dbf`, encoding);
      return file.readRecords();
    },
  };
}

export async function loadDbaseReader() {
  const { parseDbf } = await import("dbase-reader");
  return {
    table({ dbf, cpg, dbt, fpt }) {
      const { fields, rows, deleted } = parseDbf(dbf, {
        cpg: textOf(cpg),
        memo: dbt ?? fpt ?? null,
        memoIsFpt: fpt !== undefined,
      });
      const kept = rows.filter((_, i) => !deleted[i]);
      return kept.map((row) => Object.fromEntries(fields.map(({ name }, i) => [name, row[i]])));
    },
  };
}
