import { describe, expect, it } from "vitest";

import { lenientSchemas } from "../generate/lenient-schema.ts";

const element = (name: string, type: string) =>
  `\t<xs:element name="${name}" type="${type}">\n\t\t<xs:annotation>\n\t\t\t<xs:documentation>About ${name}.</xs:documentation>\n\t\t\t<xs:appinfo/>\n\t\t</xs:annotation>\n\t</xs:element>\n`;
const lenient = (schema: string) => lenientSchemas(new Map([["a.xsd", schema]])).get("a.xsd");

describe("lenientSchemas", () => {
  it("requires nothing, keeps other content, and has each element where it is used", () => {
    const schema = `${element("metadata", "metadataType")}${element("title", "titleType")}\t<xs:complexType name="metadataType"><xs:sequence><xs:element ref="title" maxOccurs="unbounded"/></xs:sequence></xs:complexType>`;
    expect(lenient(schema)).toBe(
      `${element("metadata", "metadataType")}\t<xs:complexType name="metadataType"><xs:sequence><xs:sequence><xs:element name="title" type="titleType" minOccurs="0" maxOccurs="unbounded"><xs:annotation><xs:documentation>About title.</xs:documentation></xs:annotation></xs:element></xs:sequence><xs:any minOccurs="0" maxOccurs="unbounded" processContents="skip"/></xs:sequence><xs:anyAttribute processContents="skip"/></xs:complexType>`,
    );
  });

  it("makes a list of values text, and documents the values", () => {
    const type = lenient(
      `<xs:simpleType name="progressType"><xs:restriction base="xs:token"><xs:enumeration value="Complete"/><xs:enumeration value="Planned"/></xs:restriction></xs:simpleType>`,
    );
    expect(type).toContain('One of "Complete", "Planned" in the standard.');
    expect(type).toContain('<xs:restriction base="xs:string"/>');
    expect(type).not.toContain("<xs:enumeration");
  });

  it("fails when the schema is not as expected", () => {
    expect(() => lenient(`<xs:element ref="unknown"/>`)).toThrow("<unknown> is not declared");
    expect(() => lenient(`<xs:complexType name="edomType"><xs:choice/>`)).toThrow("exactly one");
  });
});
