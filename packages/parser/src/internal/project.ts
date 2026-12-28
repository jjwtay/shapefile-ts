import type { Box, Project } from "../types.js";

/** One converted position. What is missing is not a number. */
export function projected(project: Project, x: number, y: number): readonly [number, number] {
  const [newX = Number.NaN, newY = Number.NaN] = project(x, y);
  return [newX, newY];
}

/** Converts all positions in place, and gives the box around those that are numbers. */
export function projectPositions(positions: Float64Array, project: Project): Box {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 2) {
    const [x, y] = projected(project, positions[i] ?? Number.NaN, positions[i + 1] ?? Number.NaN);
    positions[i] = x;
    positions[i + 1] = y;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      west = Math.min(west, x);
      south = Math.min(south, y);
      east = Math.max(east, x);
      north = Math.max(north, y);
    }
  }
  return [west, south, east, north];
}
