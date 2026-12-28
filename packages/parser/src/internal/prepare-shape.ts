import type { Box, PatchKind, PolygonsOptions, Project } from "../types.js";
import type { ShapeInput } from "../write-types.js";
import { closedAndWound } from "./prepare-rings.js";
import { projected, projectPositions } from "./project.js";
import type { Reporter } from "./reporter.js";

/** A shape as it goes into the file: checked, converted, closed and wound. */
export interface Prepared {
  readonly type: ShapeInput["type"];
  readonly positions: Float64Array;
  readonly z: Float64Array | undefined;
  readonly m: Float64Array | undefined;
  /** The index of the first position of each part. Nothing for points. */
  readonly parts: Uint32Array | undefined;
  readonly kinds: readonly PatchKind[] | undefined;
  readonly box: Box;
}

type ListInput = Exclude<ShapeInput, { type: "point" }>;

/** The positions, Z, M and parts of a shape. */
export type Lists = Pick<Prepared, "positions" | "z" | "m" | "parts" | "kinds">;

function boxOf(positions: Float64Array): Box {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 2) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    west = Math.min(west, x);
    south = Math.min(south, y);
    east = Math.max(east, x);
    north = Math.max(north, y);
  }
  return [west, south, east, north];
}

/** Whether the lists belong together. */
function checkLists(shape: ListInput, { fail }: Reporter): void {
  const count = shape.positions.length / 2;
  if (!Number.isInteger(count)) {
    fail("invalidRecord", "it has an x without a y");
  }
  for (const [name, list] of [
    ["Z", shape.z],
    ["M", shape.m],
  ] as const) {
    if (list !== undefined && list.length !== count) {
      fail("invalidRecord", `it has ${count} positions and ${list.length} ${name}`);
    }
  }
  if (shape.type !== "multipoint") {
    const { parts } = shape;
    const isInOrder = parts.every((start, i) => start >= (parts[i - 1] ?? 0) && start <= count);
    if ((parts[0] ?? 0) !== 0 || !isInOrder) {
      fail("invalidRecord", "its parts do not begin with 0, are out of order, or after the end");
    }
    if (shape.type === "multipatch" && shape.kinds.length !== parts.length) {
      fail("invalidRecord", `it has ${parts.length} parts and ${shape.kinds.length} kinds`);
    }
  }
}

/** The parts that have positions. */
function withoutEmpty(shape: Exclude<ListInput, { type: "multipoint" }>, { report }: Reporter) {
  const { parts, positions } = shape;
  const count = positions.length / 2;
  const isKept = (_: unknown, i: number): boolean => (parts[i + 1] ?? count) > (parts[i] ?? 0);
  const kept = parts.filter(isKept);
  if (kept.length < parts.length) {
    report("emptyPart", "it has parts without positions, which are left out");
  }
  return {
    parts: kept,
    kinds: shape.type === "multipatch" ? shape.kinds.filter(isKept) : undefined,
  };
}

function checkLengths(parts: Uint32Array, count: number, least: number, to: Reporter): void {
  if (parts.some((start, i) => (parts[i + 1] ?? count) - start < least)) {
    to.report("tooShort", `it has a part with fewer than ${least} positions`);
  }
}

function prepareLists(
  shape: ListInput,
  options: PolygonsOptions & { readonly project?: Project },
  to: Reporter,
): Prepared | null {
  checkLists(shape, to);
  const hasParts = shape.type !== "multipoint";
  if (shape.positions.length === 0 || (hasParts && shape.parts.length === 0)) {
    to.report("noPoints", "it has no positions, and is written as a null shape");
    return null;
  }
  const { project } = options;
  const positions = project === undefined ? shape.positions : shape.positions.slice();
  if (project !== undefined) {
    projectPositions(positions, project);
  }
  // One that is not a number, or infinite, makes the box so too.
  const box = boxOf(positions);
  if (!box.every(Number.isFinite)) {
    to.fail("notANumber", "some of its positions are not numbers");
  }
  if (shape.z?.every(Number.isFinite) === false) {
    to.fail("notANumber", "some of its Z are not numbers");
  }
  const lists: Lists = {
    positions,
    z: shape.z,
    m: shape.m,
    parts: undefined,
    kinds: undefined,
    ...(hasParts && withoutEmpty(shape, to)),
  };
  const whole = shape.type === "polygon" ? closedAndWound(lists, options) : lists;
  if (whole.parts !== undefined && shape.type !== "multipatch") {
    checkLengths(whole.parts, whole.positions.length / 2, shape.type === "polygon" ? 4 : 2, to);
  }
  return { type: shape.type, ...whole, box };
}

/** Makes a shape ready to be written. `null` when nothing is left of it. */
export function prepareShape(
  shape: ShapeInput,
  options: PolygonsOptions & { readonly project?: Project },
  to: Reporter,
): Prepared | null {
  if (shape.type !== "point") {
    return prepareLists(shape, options, to);
  }
  const { project } = options;
  const [x, y] = project === undefined ? [shape.x, shape.y] : projected(project, shape.x, shape.y);
  if (![x, y, shape.z ?? 0].every(Number.isFinite)) {
    to.fail("notANumber", "its position is not a number");
  }
  return {
    type: "point",
    positions: Float64Array.of(x, y),
    z: shape.z === undefined ? undefined : Float64Array.of(shape.z),
    m: shape.m === undefined ? undefined : Float64Array.of(shape.m),
    parts: undefined,
    kinds: undefined,
    box: [x, y, x, y],
  };
}
