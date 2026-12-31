import { describe, expect, it } from "vitest";
import { discoveryJourneyMetrics, mergeRoutePoints } from "./geo";
import { parseStoredWalk } from "./discoveryStorage";
import { journeyActivityTotals } from "./weeklyJourneyActivity";
import { createJourneyRecapRoute } from "./journeyRecap";
import type { PendingWalk } from "./types";

const completed: PendingWalk = {
  id: "restored", startedAt: 1000, finishedAt: 61000,
  points: [{ lng: 2.17, lat: 41.38, recordedAt: 1000 }, { lng: 2.171, lat: 41.38, recordedAt: 61000 }],
};

describe("recap geometry", () => {
  it("handles completed journal points without per-point journey IDs", () => {
    expect(discoveryJourneyMetrics(mergeRoutePoints([], completed.points)).find(journey => journey.journeyId === completed.id)).toBeUndefined();
    const route = createJourneyRecapRoute([], completed);
    expect(route.points).toMatchObject(completed.points.map(point => ({ ...point, walkId: completed.id })));
    expect(route.newGroundSegments.length).toBeGreaterThan(0);
    expect(route.bounds).toEqual({ west: 2.17, east: 2.171, south: 41.38, north: 41.38 });
    expect(completed.points[0].walkId).toBeUndefined();
  });

  it("keeps the recording interval through recap, history and sync without changing GPS times", () => {
    const walk = { ...completed, startedAt: 500, finishedAt: 90000 };
    const route = createJourneyRecapRoute([], walk);
    const synced = parseStoredWalk({
      walk_id: walk.id, achievement_eligible: true,
      started_at: new Date(walk.startedAt).toISOString(), finished_at: new Date(walk.finishedAt).toISOString(),
      coordinates: walk.points.map(({ lng, lat }) => [lng, lat]),
    });
    expect(route.points.map(point => point.recordedAt)).toEqual([1000, 61000]);
    for (const points of [route.points, mergeRoutePoints(route.points, synced.points)]) {
      const journeys = discoveryJourneyMetrics(points);
      expect(journeys[0]).toMatchObject({ startedAt: 500, finishedAt: 90000 });
      expect(journeyActivityTotals(journeys).durationMs).toBe(89500);
    }
  });

  it("keeps the full route when no ground is new and excludes unrelated journeys", () => {
    const previous = completed.points.map(point => ({ ...point, walkId: "previous", recordedAt: point.recordedAt - 120000 }));
    const route = createJourneyRecapRoute(previous, completed);
    expect(route.newGroundSegments).toEqual([]);
    expect(route.points).toHaveLength(2);
    expect(route.points.every(point => point.walkId === completed.id)).toBe(true);
  });

  it("rejects incomplete recaps before they are placed in UI state", () => {
    expect(() => createJourneyRecapRoute([], { ...completed, points: [] })).toThrow(RangeError);
  });
});
