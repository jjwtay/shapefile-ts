/** What the names and numbers of encodings in shapefiles stand for. */

/** Code pages whose names for `TextDecoder` are not `windows-` and the number. */
const NAMES: ReadonlyMap<number, string> = new Map([
  [866, "ibm866"],
  [874, "windows-874"],
  [932, "shift_jis"],
  [936, "gbk"],
  [949, "euc-kr"],
  [950, "big5"],
  [10_000, "macintosh"],
  [10_007, "x-mac-cyrillic"],
  [65_001, "utf-8"],
]);

/** Code pages, and the numbers for the language in the header of a `.dbf` that mean them. */
const LANGUAGES: readonly (readonly [codePage: number, languages: readonly number[]])[] = [
  [437, [1, 11, 13, 15, 17, 21, 24, 25, 27]],
  [737, [106, 134]],
  [850, [2, 10, 14, 16, 18, 20, 22, 26, 29, 37, 55]],
  [852, [31, 34, 35, 64, 100, 135]],
  [857, [107, 136]],
  [860, [36]],
  [861, [103]],
  [863, [28, 108]],
  [865, [8, 23, 102]],
  [866, [38, 101]],
  [874, [80, 124]],
  [932, [19, 123]],
  [936, [77, 122]],
  [949, [78, 121]],
  [950, [79, 120]],
  [1250, [200]],
  [1251, [201]],
  [1252, [3, 88, 89]],
  [1253, [203]],
  [1254, [202]],
  [1257, [204]],
  [10_000, [4]],
  [10_007, [150]],
];

const CODE_PAGE_OF: ReadonlyMap<number, number> = new Map(
  LANGUAGES.flatMap(([codePage, languages]) =>
    languages.map((language): [number, number] => [language, codePage]),
  ),
);

function nameOfCodePage(codePage: number): string {
  return NAMES.get(codePage) ?? (codePage >= 1250 ? `windows-${codePage}` : `cp${codePage}`);
}

/**
 * The encoding for the language in the header of a `.dbf`. There is none for 87:
 * it means that of the computer that wrote the file, and programs write it
 * whatever the encoding is.
 */
export function encodingOfLanguage(language: number): string | undefined {
  const codePage = CODE_PAGE_OF.get(language);
  return codePage === undefined ? undefined : nameOfCodePage(codePage);
}

/** The encoding that a `.cpg` names, in one of the many ways that programs write it. */
export function encodingOfName(name: string): string {
  const text = name.trim().toLowerCase();
  const language = /^ldid\/(\d+)$/.exec(text)?.[1];
  if (language !== undefined) {
    return encodingOfLanguage(Number(language)) ?? "windows-1252";
  }
  const iso = /^(?:iso)?[ _-]?8859[ _-]?(\d{1,2})$/.exec(text)?.[1];
  if (iso !== undefined) {
    return `iso-8859-${iso}`;
  }
  const codePage = /^(?:ansi|oem|cp|ibm|windows)?[ _-]?(\d{3,5})$/.exec(text)?.[1];
  return codePage === undefined ? text : nameOfCodePage(Number(codePage));
}
