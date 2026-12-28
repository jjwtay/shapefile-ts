import type { Box, Project } from "../types.js";

/** Converts all positions in place, and gives the box around them. */
export function projectPositions(positions: Float64Array, project: Project): Box {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 2) {
    const [x, y] = project(positions[i] ?? Number.NaN, positions[i + 1] ?? Number.NaN);
    positions[i] = x;
    positions[i + 1] = y;
    west = Math.min(west, x);
    south = Math.min(south, y);
    east = Math.max(east, x);
    north = Math.max(north, y);
  }
  return [west, south, east, north];
}
