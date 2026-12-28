import type { ShapeType } from "../types.js";

/** What the number of a shape type means. */
export interface TypeOfCode {
  /** `null` for the null shape. */
  readonly type: ShapeType | null;
  readonly hasZ: boolean;
  /** Whether it can have M: it is optional in all of them. */
  readonly hasM: boolean;
}

const FLAT: readonly (readonly [number, ShapeType])[] = [
  [1, "point"],
  [3, "polyline"],
  [5, "polygon"],
  [8, "multipoint"],
];

const TYPES: ReadonlyMap<number, TypeOfCode> = new Map<number, TypeOfCode>([
  [0, { type: null, hasZ: false, hasM: false }],
  ...FLAT.flatMap(([code, type]): [number, TypeOfCode][] => [
    [code, { type, hasZ: false, hasM: false }],
    [code + 10, { type, hasZ: true, hasM: true }],
    [code + 20, { type, hasZ: false, hasM: true }],
  ]),
  [31, { type: "multipatch", hasZ: true, hasM: true }],
]);

/** The type with this number, if there is one. */
export function typeOfCode(code: number): TypeOfCode | undefined {
  return TYPES.get(code);
}
