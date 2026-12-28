import type { PatchKind, PointShape, Positions, Project, Shape } from "../types.js";
import { viewOf } from "./bytes.js";
import { readBox } from "./header.js";
import { isNoData, readDoubles, readMeasures } from "./numbers.js";
import { readParts } from "./parts.js";
import { projected, projectPositions } from "./project.js";
import type { Reporter } from "./reporter.js";
import { type TypeOfCode, typeOfCode } from "./shape-types.js";

const PATCH_KINDS: readonly PatchKind[] = [
  "triangleStrip",
  "triangleFan",
  "outerRing",
  "innerRing",
  "firstRing",
  "ring",
];

/** A record's content, and how to read it. */
interface Content {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  readonly of: TypeOfCode;
  readonly project: Project | undefined;
  readonly to: Reporter;
}

/** Fails when the content has fewer than `size` bytes. */
function need({ bytes, to }: Content, size: number): void {
  if (bytes.length < size) {
    to.fail("invalidRecord", `it has ${bytes.length} bytes and needs ${size}`);
  }
}

/** A count that is not negative. What it counts is checked with {@link need}. */
function readCount({ view, to }: Content, at: number, what: string): number {
  const count = view.getInt32(at, true);
  return count < 0 ? to.fail("invalidRecord", `it has ${count} ${what}`) : count;
}

function readPoint(content: Content): PointShape | null {
  const { bytes, view, of, project, to } = content;
  need(content, of.hasZ ? 28 : 20);
  let [x, y]: readonly [number, number] = [view.getFloat64(4, true), view.getFloat64(12, true)];
  if (project !== undefined && !Number.isNaN(x) && !Number.isNaN(y)) {
    [x, y] = projected(project, x, y);
  }
  if (Number.isNaN(x) || Number.isNaN(y)) {
    to.report("notANumber", "its position is not a number");
    return null;
  }
  const measureAt = of.hasZ ? 28 : 20;
  const m =
    of.hasM && bytes.length >= measureAt + 8 ? view.getFloat64(measureAt, true) : Number.NaN;
  return {
    type: "point",
    x,
    y,
    ...(of.hasZ && { z: view.getFloat64(20, true) }),
    ...(!isNoData(m) && { m }),
  };
}

/** The positions from `at`, with the Z and M that follow. `null` when there are none. */
function readPositions(content: Content, at: number, count: number): Positions | null {
  const { bytes, view, of, project, to } = content;
  const zAt = at + 16 * count;
  // Before each list of Z or M is its range.
  const listBytes = 16 + 8 * count;
  const mAt = of.hasZ ? zAt + listBytes : zAt;
  need(content, mAt);
  if (count === 0) {
    to.report("noPoints", "it has no positions");
    return null;
  }
  const positions = readDoubles(bytes, at, 2 * count);
  const box = project === undefined ? readBox(view, 4) : projectPositions(positions, project);
  if (positions.some(Number.isNaN)) {
    to.report("notANumber", "some of its positions are not numbers");
  }
  const m =
    of.hasM && bytes.length >= mAt + listBytes ? readMeasures(bytes, mAt + 16, count) : undefined;
  return {
    box,
    positions,
    ...(of.hasZ && { z: readDoubles(bytes, zAt + 16, count) }),
    ...(m !== undefined && { m }),
  };
}

function readMultiPoint(content: Content): Shape | null {
  need(content, 40);
  const positions = readPositions(content, 40, readCount(content, 36, "positions"));
  return positions && { type: "multipoint", ...positions };
}

function readKinds({ view, to }: Content, at: number, kept: readonly number[]): PatchKind[] {
  return kept.map((part) => {
    const kind = view.getInt32(at + 4 * part, true);
    return PATCH_KINDS[kind] ?? to.fail("invalidRecord", `part ${part} is of the kind ${kind}`);
  });
}

function readWithParts(
  content: Content,
  type: "polyline" | "polygon" | "multipatch",
): Shape | null {
  need(content, 44);
  const partCount = readCount(content, 36, "parts");
  const count = readCount(content, 40, "positions");
  const isPatch = type === "multipatch";
  const kindsAt = 44 + 4 * partCount;
  const positionsAt = isPatch ? kindsAt + 4 * partCount : kindsAt;
  need(content, positionsAt + 16 * count);
  if (partCount === 0) {
    content.to.report("noPoints", "it has no parts");
    return null;
  }
  const { starts, kept } = readParts(content.view, 44, partCount, count, content.to);
  const positions = readPositions(content, positionsAt, count);
  if (positions === null) {
    return null;
  }
  if (!isPatch) {
    return { type, parts: starts, ...positions };
  }
  const { z = new Float64Array(count), ...rest } = positions;
  return { type, parts: starts, kinds: readKinds(content, kindsAt, kept), ...rest, z };
}

/**
 * Reads the content of a record.
 *
 * @param fileCode - The shape type of the file, which that of the record should be.
 */
export function readShape(
  bytes: Uint8Array,
  fileCode: number,
  project: Project | undefined,
  to: Reporter,
): Shape | null {
  const view = viewOf(bytes);
  if (bytes.length < 4) {
    return to.fail("invalidRecord", `it has ${bytes.length} bytes`);
  }
  const code = view.getInt32(0, true);
  const of = typeOfCode(code);
  if (of === undefined) {
    return to.fail("unknownType", `there is no shape type ${code}`);
  }
  if (of.type === null) {
    return null;
  }
  if (code !== fileCode) {
    to.report("otherType", `it has the shape type ${code}, and the file ${fileCode}`);
  }
  const content: Content = { bytes, view, of, project, to };
  switch (of.type) {
    case "point":
      return readPoint(content);
    case "multipoint":
      return readMultiPoint(content);
    default:
      return readWithParts(content, of.type);
  }
}
