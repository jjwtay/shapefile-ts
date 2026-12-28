/**
 * Changes the schema of FGDC, before types are generated from it, so that real
 * documents fit: they leave out what is required, and add what the schema does
 * not have. The copies in `schemas/` stay as they were published.
 */

interface Declared {
  readonly type: string;
  readonly annotation: string;
}

/** Those that can be mixed in one `<attrdomv>`, so that their order has to be kept. */
const DOMAINS: ReadonlySet<string> = new Set(["edom", "rdom", "codesetd", "udom"]);
/** What is kept beside the known content. The types have it as `content` and `otherAttributes`. */
const ANY = `<xs:any minOccurs="0" maxOccurs="unbounded" processContents="skip"/>`;
const ANY_ATTRIBUTE = `<xs:anyAttribute processContents="skip"/>`;

const GLOBAL_ELEMENT =
  /^\t<xs:element name="(\w+)" type="([\w:]+)">([\s\S]*?)^\t<\/xs:element>\r?\n/gm;

function declaredIn(schemas: ReadonlyMap<string, string>): ReadonlyMap<string, Declared> {
  const declared = new Map<string, Declared>();
  for (const schema of schemas.values()) {
    for (const [, name = "", type = "", content = ""] of schema.matchAll(GLOBAL_ELEMENT)) {
      const [documentation = ""] =
        /<xs:documentation>[\s\S]*?<\/xs:documentation>/.exec(content) ?? [];
      declared.set(name, { type, annotation: `<xs:annotation>${documentation}</xs:annotation>` });
    }
  }
  return declared;
}

/** `schema` with exactly one `find` replaced. */
function replaceOne(schema: string, find: RegExp, replacement: string): string {
  if (schema.match(new RegExp(find, "g"))?.length !== 1) {
    throw new Error(`expected exactly one ${String(find)}`);
  }
  return schema.replace(find, replacement);
}

/** Enumerations become text, and their values part of the documentation. */
function withoutEnumerations(schema: string): string {
  return schema.replaceAll(
    /(<xs:simpleType name="\w+">)\s*<xs:restriction base="xs:token">((?:\s*<xs:enumeration value="[^"]*"\/>)+)\s*<\/xs:restriction>/g,
    (_, start: string, values: string) => {
      const list = [...values.matchAll(/value="([^"]*)"/g)].map(([, value]) => `"${value}"`);
      return `${start}<xs:annotation><xs:documentation>One of ${list.join(", ")} in the standard. Files have others.</xs:documentation></xs:annotation><xs:restriction base="xs:string"/>`;
    },
  );
}

/** Any other elements and attributes are kept, in each type that has elements. */
function withAny(schema: string): string {
  return schema.replaceAll(
    /(<xs:complexType name="\w+">\s*)(<xs:(sequence|choice)[\s\S]*?<\/xs:\3>)(\s*<\/xs:complexType>)/g,
    `$1<xs:sequence>$2${ANY}</xs:sequence>${ANY_ATTRIBUTE}$4`,
  );
}

/**
 * The schemas, by file name, changed so that:
 *
 * - nothing is required;
 * - other elements and attributes are kept;
 * - a list of values is text;
 * - `<attrdomv>` has any number of domains, and `<edom>` has one value, as in
 *   all of the documents that were looked at;
 * - each element is in the type that uses it, and only `<metadata>` is a root.
 */
export function lenientSchemas(schemas: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  const declared = declaredIn(schemas);
  const lenient = (schema: string): string => {
    let text = schema;
    if (text.includes(`name="edomType"`)) {
      text = replaceOne(
        text,
        /(<xs:complexType name="edomType">\s*<xs:sequence) maxOccurs="unbounded">/,
        "$1>",
      );
      text = replaceOne(
        text,
        /(<xs:complexType name="attrdomvType">\s*<xs:choice)>/,
        `$1 maxOccurs="unbounded">`,
      );
    }
    text = text.replaceAll(GLOBAL_ELEMENT, (all, name: string) =>
      name === "metadata" || DOMAINS.has(name) ? all : "",
    );
    text = text.replaceAll(
      /<xs:element ref="(\w+)"((?: maxOccurs="\w+"| minOccurs="\w+")*)\/>/g,
      (_, name: string, occurs: string) => {
        const target = declared.get(name);
        if (target === undefined) {
          throw new Error(`<${name}> is not declared`);
        }
        const bounds = `minOccurs="0"${/ maxOccurs="\w+"/.exec(occurs)?.[0] ?? ""}`;
        return DOMAINS.has(name)
          ? `<xs:element ref="${name}" ${bounds}/>`
          : `<xs:element name="${name}" type="${target.type}" ${bounds}>${target.annotation}</xs:element>`;
      },
    );
    return withAny(withoutEnumerations(text));
  };
  return new Map([...schemas].map(([file, schema]) => [file, lenient(schema)]));
}
