import { expect, it } from "vitest";
import { rewardUpdates, statUpdates } from "./discoveryUpdates";
import { unlockMapRewards } from "./goalRewards";
import { discoveryJourneyMetrics } from "./geo";
import { journeyHistoryEntries } from "./journeyHistory";

it("groups a badge with its map, retaining either one until reviewed", () => {
  const rewards = unlockMapRewards({ selected: "standard", unlocked: ["standard"] }, ["momentum"]);
  expect(rewardUpdates(["momentum"], rewards)).toMatchObject([{ achievement: true, appearance: true }]);
  expect(rewardUpdates([], rewards)).toMatchObject([{ achievement: false, appearance: true }]);
  const viewed = { ...rewards, viewed: rewards.unlocked };
  expect(rewardUpdates(["momentum"], viewed)).toMatchObject([{ achievement: true, appearance: false }]);
  expect(rewardUpdates([], viewed)).toEqual([]);
});

it("keeps the record identity until another journey beats it and skips the starting level", () => {
  const routes = discoveryJourneyMetrics([
    { lng: 1, lat: 1, walkId: "first", recordedAt: 1 },
    { lng: 1.002, lat: 1, walkId: "first", recordedAt: 2 },
    { lng: 2, lat: 1, walkId: "second", recordedAt: 3 },
    { lng: 2.007, lat: 1, walkId: "second", recordedAt: 4 },
  ]);
  const journeys = journeyHistoryEntries(routes, []);
  expect(statUpdates(0, [], [])).toEqual([]);
  expect(statUpdates(1, [], journeys.slice(0, 1))).toMatchObject([{ id: "record:first" }]);
  expect(statUpdates(5, [], journeys)).toMatchObject([{ id: "record:second" }, { id: "level:wayfinder" }]);
});
