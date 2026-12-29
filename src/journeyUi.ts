export const detents = ["collapsed", "half", "full"] as const;
export type Detent = typeof detents[number];
export type SheetHeights = Record<Detent, number>;

export function adjacentDetent(current: Detent, direction: -1 | 1): Detent {
  return detents[Math.max(0, Math.min(detents.length - 1, detents.indexOf(current) + direction))];
}

/** Slow releases snap to the nearest stop. A flick commits to at least the adjacent stop. */
export function releaseDetent(heights: SheetHeights, start: Detent, height: number, velocity: number): Detent {
  const nearest = detents.reduce((best, stop) =>
    Math.abs(heights[stop] - height) < Math.abs(heights[best] - height) ? stop : best, start);
  if (Math.abs(velocity) < 0.5) return nearest;
  if (velocity > 0) return heights[nearest] > heights[start] ? nearest : adjacentDetent(start, 1);
  return heights[nearest] < heights[start] ? nearest : adjacentDetent(start, -1);
}

export function isInSystemGestureZone(viewportHeight: number, pointerY: number): boolean {
  return pointerY >= viewportHeight - 48;
}
