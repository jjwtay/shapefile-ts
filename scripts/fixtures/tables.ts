/** The tables that GDAL makes: one for each encoding, with fields of every type. */

/** A table to make. */
export interface Table {
  /** The encoding, by the name that GDAL has for it. It is the name of the file too. */
  readonly encoding: string;
  readonly text: string;
}

export const TABLES: readonly Table[] = [
  { encoding: "UTF-8", text: "Zürich 東京 😀" },
  { encoding: "ISO-8859-1", text: "Zürich" },
  { encoding: "CP1250", text: "Łódź" },
  { encoding: "CP1251", text: "Москва" },
  { encoding: "CP437", text: "Málaga ½" },
  { encoding: "CP850", text: "Århus ®" },
  { encoding: "CP866", text: "Киев" },
];

/** The types of the columns, as GDAL reads them from a `.csvt`. */
export const TYPES =
  "String(40),Integer(9),Integer64(18),Real(12.3),Date(10),Integer(Boolean),String(5)";

/** The content of the `.csv` that GDAL makes the table from. */
export function csvOf({ text }: Table): string {
  return [
    "name,count,large,area,day,open,empty",
    `${text},-12,9007199254740993,1234.5,2026/12/28,1,`,
    `${text} ${text},7,12,-0.125,1901/01/02,0,`,
    ",,,,,,",
    "",
  ].join("\n");
}
