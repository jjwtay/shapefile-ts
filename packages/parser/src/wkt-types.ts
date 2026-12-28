/** The types of coordinate systems in WKT. */

/** A part of WKT: a keyword and what is in its brackets, such as `UNIT["Meter",1.0]`. */
export interface WktNode {
  /** As the text has it, such as `PROJCS`. */
  readonly keyword: string;
  /** What is in the brackets. Empty for a word without them, such as `EAST`. */
  readonly values: readonly WktValue[];
}

/** Text, a number, or a part with its own brackets. */
export type WktValue = string | number | WktNode;

/** The unit of the positions. */
export interface CrsUnit {
  /** The name, such as `Meter` or `Foot_US`. */
  readonly name: string;
  /** How many meters it has, or radians in a geographic system. */
  readonly factor: number;
}

/** What a `.prj` says about the positions. */
export interface Crs {
  /** The name of the system, such as `WGS_1984_UTM_Zone_32N`. */
  readonly name: string;
  /** `"geographic"` for longitude and latitude, and `"projected"` for a map. */
  readonly kind: "geographic" | "projected" | "other";
  /** Whether the positions are longitude and latitude in degrees, whatever the datum is. */
  readonly isDegrees: boolean;
  readonly unit?: CrsUnit;
  /**
   * The code of EPSG, when the text names it, or is the same as one of a list of
   * common systems. It is left out when there is a doubt. With heights, it is that of
   * the system without them.
   */
  readonly epsg?: number;
  /** The name of the system of the heights, when there is one. */
  readonly vertical?: string;
}
