import { describe, expect, it } from "vitest";

import { lenientIso } from "../generate/lenient-iso.ts";

const ANY = `<xs:any minOccurs="0" maxOccurs="unbounded" processContents="skip"/>`;

describe("lenientIso", () => {
  it("requires nothing, and keeps other content", () => {
    expect(
      lenientIso(
        `<xs:complexType name="A_Type"><xs:sequence><xs:element name="a" type="b"/></xs:sequence><xs:attribute name="c" use="required"/></xs:complexType>`,
      ),
    ).toBe(
      `<xs:complexType name="A_Type"><xs:sequence><xs:sequence><xs:element name="a" type="b" minOccurs="0"/></xs:sequence>${ANY}</xs:sequence><xs:attribute name="c"/><xs:anyAttribute processContents="skip"/></xs:complexType>`,
    );
  });

  it("adds it to an empty type, and not to an extension, which has it from its base", () => {
    expect(
      lenientIso(`<xs:complexType name="A_Type" abstract="true"><xs:sequence/></xs:complexType>`),
    ).toContain(`<xs:sequence>${ANY}</xs:sequence>`);
    const extension = `<xs:complexType name="B_Type"><xs:complexContent><xs:extension base="A_Type"><xs:sequence/></xs:extension></xs:complexContent></xs:complexType>`;
    expect(lenientIso(extension)).toBe(extension);
  });

  it("leaves out GML but for times", () => {
    expect(
      lenientIso(
        `<xs:sequence><xs:element ref="gml:Point"/><xs:element ref="gml:AbstractTimePrimitive"/></xs:sequence>`,
      ),
    ).toBe(
      `<xs:sequence><xs:element ref="gml:AbstractTimePrimitive" minOccurs="0"/></xs:sequence>`,
    );
  });
});
