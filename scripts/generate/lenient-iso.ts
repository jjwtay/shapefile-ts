/**
 * Changes the schemas of ISO 19139 and ISO 19110, before types are generated from
 * them, so that real documents fit and the parser stays small.
 */

/** What is kept beside the known content. The types have it as `content` and `otherAttributes`. */
const ANY = `<xs:any minOccurs="0" maxOccurs="unbounded" processContents="skip"/>`;
const ANY_ATTRIBUTE = `<xs:anyAttribute processContents="skip"/>`;

/** The parts of GML that metadata uses: times, measures and codes. It is written by hand. */
export const SMALL_GML = `<?xml version="1.0" encoding="utf-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:gml="http://www.opengis.net/gml/3.2" targetNamespace="http://www.opengis.net/gml/3.2" elementFormDefault="qualified">
  <xs:simpleType name="NilReasonType"><xs:restriction base="xs:string"/></xs:simpleType>
  <xs:complexType name="CodeType"><xs:simpleContent><xs:extension base="xs:string"><xs:attribute name="codeSpace" type="xs:string"/></xs:extension></xs:simpleContent></xs:complexType>
  <xs:complexType name="MeasureType"><xs:simpleContent><xs:extension base="xs:double"><xs:attribute name="uom" type="xs:string"/></xs:extension></xs:simpleContent></xs:complexType>
  <xs:complexType name="LengthType"><xs:simpleContent><xs:extension base="gml:MeasureType"/></xs:simpleContent></xs:complexType>
  <xs:complexType name="AngleType"><xs:simpleContent><xs:extension base="gml:MeasureType"/></xs:simpleContent></xs:complexType>
  <xs:complexType name="ScaleType"><xs:simpleContent><xs:extension base="gml:MeasureType"/></xs:simpleContent></xs:complexType>
  <xs:complexType name="TimePositionType">
    <xs:annotation><xs:documentation>A date or a time, such as "2023" or "2023-01-01".</xs:documentation></xs:annotation>
    <xs:simpleContent><xs:extension base="xs:string"><xs:attribute name="frame" type="xs:string"/><xs:attribute name="calendarEraName" type="xs:string"/><xs:attribute name="indeterminatePosition" type="xs:string"/></xs:extension></xs:simpleContent>
  </xs:complexType>
  <xs:attribute name="id" type="xs:string"/>
  <xs:complexType name="AbstractTimePrimitiveType" abstract="true">
    <xs:sequence><xs:element name="description" type="xs:string" minOccurs="0"/>${ANY}</xs:sequence>
    <xs:attribute ref="gml:id"/>${ANY_ATTRIBUTE}
  </xs:complexType>
  <xs:element name="AbstractTimePrimitive" type="gml:AbstractTimePrimitiveType" abstract="true"/>
  <xs:complexType name="TimeInstantType">
    <xs:annotation><xs:documentation>One time.</xs:documentation></xs:annotation>
    <xs:complexContent><xs:extension base="gml:AbstractTimePrimitiveType"><xs:sequence><xs:element name="timePosition" type="gml:TimePositionType" minOccurs="0"/></xs:sequence></xs:extension></xs:complexContent>
  </xs:complexType>
  <xs:element name="TimeInstant" type="gml:TimeInstantType" substitutionGroup="gml:AbstractTimePrimitive"/>
  <xs:complexType name="TimePeriodType">
    <xs:annotation><xs:documentation>The time from a beginning to an end.</xs:documentation></xs:annotation>
    <xs:complexContent><xs:extension base="gml:AbstractTimePrimitiveType"><xs:sequence><xs:element name="beginPosition" type="gml:TimePositionType" minOccurs="0"/><xs:element name="endPosition" type="gml:TimePositionType" minOccurs="0"/></xs:sequence></xs:extension></xs:complexContent>
  </xs:complexType>
  <xs:element name="TimePeriod" type="gml:TimePeriodType" substitutionGroup="gml:AbstractTimePrimitive"/>
</xs:schema>`;

/** The two attributes for links that files have. */
export const SMALL_XLINK = `<?xml version="1.0" encoding="utf-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="http://www.w3.org/1999/xlink">
  <xs:attribute name="href" type="xs:string"/>
  <xs:attribute name="title" type="xs:string"/>
</xs:schema>`;

/** Those of catalogs for units, code lists and coordinate systems, which need most of GML. */
const CATALOG_PARTS = /<xs:include schemaLocation="[^"]*(?:uomItem|codelistItem|crsItem)\.xsd"\/>/g;
const OF_CATALOG_PARTS =
  /gmx:(?:CT_(?:Codelist|Crs|Uom)|CodeListDictionary|ML_|CodeDefinition|CodeAlternative|ClAlternative|Uom|Crs|Datum)/;

/** Each global component of a schema, with what is in it. */
const COMPONENT =
  /<xs:(complexType|element|group) name="(\w+)"(?:[^>]*\/>|[^>]*>[\s\S]*?<\/xs:\1>)/g;

/** Any other elements and attributes are kept, in each type that is not an extension. */
function withAny(schema: string): string {
  return schema.replaceAll(
    /(<xs:complexType name="\w+"[^>]*>(?:\s*<xs:annotation>[\s\S]*?<\/xs:annotation>)?\s*)(<xs:(sequence|choice)[^>]*\/>|<xs:(sequence|choice)[^>]*>(?:(?!<xs:complexType)[\s\S])*?<\/xs:\4>)((?:(?!<xs:complexType)[\s\S])*?)(<\/xs:complexType>)/g,
    (_, start: string, content: string, _a, _b, attributes: string, end: string) =>
      `${start}<xs:sequence>${content.endsWith("/>") && !content.includes("</") ? "" : content}${ANY}</xs:sequence>${attributes}${ANY_ATTRIBUTE}${end}`,
  );
}

/** A schema of ISO, changed so that nothing is required and other content is kept. */
export function lenientIso(schema: string): string {
  let text = schema.replaceAll(/<!--[\s\S]*?-->/g, "").replaceAll(CATALOG_PARTS, "");
  if (text.includes('targetNamespace="http://www.isotc211.org/2005/gmx"')) {
    text = text.replaceAll(COMPONENT, (all) =>
      OF_CATALOG_PARTS.test(all) || /name="(?:CT_(?:Codelist|Crs|Uom))/.test(all) ? "" : all,
    );
  }
  return withAny(
    text
      // The US Census Bureau writes 9,999,999,999,999 for no limit.
      .replaceAll(`base="xs:nonNegativeInteger"`, `base="xs:string"`)
      // Codes in the place of a text are kept as other content.
      .replaceAll(/ substitutionGroup="gco:CharacterString"/g, "")
      // What GML has beside times is kept as other content too.
      .replaceAll(/<xs:element ref="gml:(?!AbstractTimePrimitive")[^>]*\/>/g, "")
      // Of the eight attributes for links, files have these two. Others are kept too.
      .replaceAll(
        /<xs:attributeGroup ref="xlink:simpleAttrs"\/>/g,
        `<xs:attribute ref="xlink:href"/><xs:attribute ref="xlink:title"/>`,
      )
      .replaceAll(/ use="required"/g, "")
      .replaceAll(
        /(<xs:element (?:ref|name)="[\w:]+"[^>]*?)(\/?>)/g,
        (all, start: string, end: string) =>
          /^<xs:element name="[A-Z]\w*_\w+|abstract="true"/.test(all)
            ? all
            : `${start.replace(/ minOccurs="\d+"/, "")} minOccurs="0"${end}`,
      ),
  );
}
