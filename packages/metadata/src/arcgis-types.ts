/**
 * The types of the metadata of ArcGIS. The format has no public schema, so they
 * are written by hand from real documents. What they do not name is kept in
 * `content` and `otherAttributes`. The parser is generated from them.
 */
import type { XmlNode } from "@xmlez/adapter";

/** Attributes that the types have no name for. */
export type ArcgisAttributes = Readonly<Record<string, string>>;

/**
 * A `.shp.xml` of ArcGIS. Properties have the names of the elements. The parts of
 * FGDC that older versions add, such as `<idinfo>`, are in `content`.
 *
 * @xmlRoot metadata
 */
export interface ArcgisMetadata {
  /**
   * When it was made, and how the shapefile was.
   *
   * @xmlElement Esri
   */
  readonly esri?: ArcgisEsri;
  /** The title, summary, description, credits and so on. */
  readonly dataIdInfo?: ArcgisIdentification;
  /** The coordinate system. */
  readonly refSysInfo?: ArcgisReferenceSystems;
  /** The fields. */
  readonly eainfo?: ArcgisEntities;
  /** Who to ask about the metadata. */
  readonly mdContact?: readonly ArcgisContact[];
  /** The date of the metadata, such as `20160805`. */
  readonly mdDateSt?: ArcgisText;
  /**
   * All other parts.
   *
   * @xmlAny
   */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Text that ArcGIS can keep up to date by itself. */
export interface ArcgisText {
  /** @xmlText */
  readonly value: string;
  /**
   * `"TRUE"` when ArcGIS writes the text again from the data. Leave it out for text of
   * your own.
   *
   * @xmlAttribute Sync
   */
  readonly sync?: string;
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** What ArcGIS notes for itself. */
export interface ArcgisEsri {
  /**
   * The day the metadata was made, such as `20160805`.
   *
   * @xmlElement CreaDate
   */
  readonly creaDate?: string;
  /**
   * The time, such as `15003700`.
   *
   * @xmlElement CreaTime
   */
  readonly creaTime?: string;
  /**
   * The day of the last change.
   *
   * @xmlElement ModDate
   */
  readonly modDate?: string;
  /**
   * The time of the last change.
   *
   * @xmlElement ModTime
   */
  readonly modTime?: string;
  /**
   * Such as `1.0`.
   *
   * @xmlElement ArcGISFormat
   */
  readonly arcGISFormat?: string;
  /**
   * The standard it is edited in, such as `FGDC`.
   *
   * @xmlElement ArcGISProfile
   */
  readonly arcGISProfile?: string;
  /** The scales it is made for. */
  readonly scaleRange?: ArcgisScaleRange;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** The scales a map can show the data at, as in 1 to 5,000. */
export interface ArcgisScaleRange {
  /** The most detailed, such as `5000`. */
  readonly maxScale?: string;
  /** The least detailed, such as `150000000`. */
  readonly minScale?: string;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** What the data is. */
export interface ArcgisIdentification {
  /** The title is in it. */
  readonly idCitation?: ArcgisCitation;
  /** The description. ArcGIS writes HTML into it. */
  readonly idAbs?: ArcgisText;
  /** The summary. */
  readonly idPurp?: ArcgisText;
  /** The credits. */
  readonly idCredit?: readonly ArcgisText[];
  /** The tags. */
  readonly searchKeys?: readonly ArcgisKeywords[];
  /** Who to ask about the data. */
  readonly idPoC?: readonly ArcgisContact[];
  /** Limits of the use, such as a license. */
  readonly resConst?: readonly ArcgisConstraints[];
  /** Where the data is. */
  readonly dataExt?: readonly ArcgisExtent[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** How to cite the data. */
export interface ArcgisCitation {
  /** The title. */
  readonly resTitle?: ArcgisText;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Tags. */
export interface ArcgisKeywords {
  readonly keyword?: readonly ArcgisText[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A person or an organization. */
export interface ArcgisContact {
  /** The name of the person. */
  readonly rpIndName?: ArcgisText;
  /** The name of the organization. */
  readonly rpOrgName?: ArcgisText;
  /** What the person does there. */
  readonly rpPosName?: ArcgisText;
  /**
   * The address, the role and so on.
   *
   * @xmlAny
   */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Limits of the use. */
export interface ArcgisConstraints {
  /**
   * Those in words.
   *
   * @xmlElement Consts
   */
  readonly consts?: readonly ArcgisUseLimits[];
  /**
   * Those of the law or for security.
   *
   * @xmlAny
   */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Limits of the use in words. */
export interface ArcgisUseLimits {
  /** ArcGIS writes HTML into it. */
  readonly useLimit?: readonly ArcgisText[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Where the data is. */
export interface ArcgisExtent {
  readonly geoEle?: readonly ArcgisGeographicExtent[];
  /**
   * The times, for example.
   *
   * @xmlAny
   */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** Where the data is on the map. */
export interface ArcgisGeographicExtent {
  /** @xmlElement GeoBndBox */
  readonly geoBndBox?: ArcgisBox;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A box. The numbers are text here, as ArcGIS wrote them. */
export interface ArcgisBox {
  /**
   * `"search"` for one in degrees, and `"native"` for one in the units of the data.
   *
   * @xmlAttribute
   */
  readonly esriExtentType?: string;
  readonly westBL?: ArcgisText;
  readonly eastBL?: ArcgisText;
  readonly southBL?: ArcgisText;
  readonly northBL?: ArcgisText;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** The coordinate systems. */
export interface ArcgisReferenceSystems {
  /** @xmlElement RefSystem */
  readonly refSystem?: readonly ArcgisReferenceSystem[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A coordinate system. */
export interface ArcgisReferenceSystem {
  readonly refSysID?: ArcgisReferenceSystemId;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** The name or the code of a coordinate system. */
export interface ArcgisReferenceSystemId {
  readonly identCode?: ArcgisIdentCode;
  /** Whose code it is, such as `EPSG`. */
  readonly idCodeSpace?: ArcgisText;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A code, which newer versions of ArcGIS have in an attribute, and older ones as text. */
export interface ArcgisIdentCode {
  /**
   * Such as `4326`.
   *
   * @xmlAttribute
   */
  readonly code?: string;
  /**
   * Such as `GCS_WGS_1984`.
   *
   * @xmlText
   */
  readonly value?: string;
  /** @xmlAttribute Sync */
  readonly sync?: string;
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** The fields. */
export interface ArcgisEntities {
  /** One for each table. A shapefile has one. */
  readonly detailed?: readonly ArcgisEntity[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A table. */
export interface ArcgisEntity {
  /**
   * The name of the table.
   *
   * @xmlAttribute Name
   */
  readonly name?: string;
  readonly enttyp?: ArcgisEntityType;
  /** The fields. */
  readonly attr?: readonly ArcgisField[];
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** What the rows of a table are. */
export interface ArcgisEntityType {
  /** The name. */
  readonly enttypl?: ArcgisText;
  /** Such as `Feature Class`. */
  readonly enttypt?: ArcgisText;
  /** How many rows there are. */
  readonly enttypc?: ArcgisText;
  /** What they are. */
  readonly enttypd?: ArcgisText;
  /** Who says so. */
  readonly enttypds?: ArcgisText;
  /** @xmlAny */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}

/** A field. */
export interface ArcgisField {
  /** The name, which can be longer than the 10 bytes of a `.dbf`. */
  readonly attrlabl?: ArcgisText;
  /** The name to show. */
  readonly attalias?: ArcgisText;
  /** Such as `String`, `Double`, `OID` or `Geometry`. */
  readonly attrtype?: ArcgisText;
  /** The width. */
  readonly attwidth?: ArcgisText;
  /** How many digits it has. */
  readonly atprecis?: ArcgisText;
  /** How many of them are behind the point. */
  readonly attscale?: ArcgisText;
  /** What the field is. */
  readonly attrdef?: ArcgisText;
  /** Who says so. */
  readonly attrdefs?: ArcgisText;
  /**
   * The values it can have, for example.
   *
   * @xmlAny
   */
  readonly content?: readonly XmlNode[];
  /** @xmlAnyAttribute */
  readonly otherAttributes?: ArcgisAttributes;
}
