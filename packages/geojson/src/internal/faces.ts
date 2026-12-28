import type { MultiPatchShape } from "@shapefile-ts/parser";
import type { Position } from "geojson";

import { partsOf, type Tell } from "./positions.js";

/** The rings of each face of a multipatch: triangles, and rings with their holes. */
export function facesOf(shape: MultiPatchShape, tell: Tell): Position[][][] {
  const faces: Position[][][] = [];
  /** The face that the next holes belong to. */
  let open: Position[][] | undefined;
  for (const [i, part] of partsOf(shape, tell).entries()) {
    const kind = shape.kinds[i];
    if (kind === "triangleStrip" || kind === "triangleFan") {
      open = undefined;
      for (const [j, last] of part.slice(2).entries()) {
        const first = part[kind === "triangleFan" ? 0 : j];
        const second = part[j + 1];
        if (first !== undefined && second !== undefined) {
          faces.push([[first, second, last, first]]);
        }
      }
    } else if (open !== undefined && (kind === "innerRing" || kind === "ring")) {
      open.push(part);
    } else {
      const face = [part];
      faces.push(face);
      // After a ring that stands alone, the next one does too.
      open = kind === "outerRing" || kind === "firstRing" ? face : undefined;
    }
  }
  return faces;
}
