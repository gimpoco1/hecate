import { useEffect, useState } from "react";
import type { PersonalAchievementId } from "./achievements";
import { earnedCityMilestones, WORLD_MILESTONE_TIERS, type EarnedCityMilestone, type WorldMilestoneTier } from "./badges";
import { MAP_REWARDS, type RewardState } from "./goalRewards";
import { discoveryRecords, type JourneyHistoryEntry } from "./journeyHistory";
import type { CityBoundary } from "./city";

type CityProgress = { city: CityBoundary; distance: number };
type StatUpdate =
  | { kind: "level"; id: string; level: WorldMilestoneTier }
  | { kind: "city"; id: string; milestone: EarnedCityMilestone }
  | { kind: "record"; id: string; journey: JourneyHistoryEntry };

export type DiscoveryUpdate = StatUpdate | {
  kind: "reward";
  id: string;
  reward: (typeof MAP_REWARDS)[number];
  achievement: boolean;
  appearance: boolean;
};

export function rewardUpdates(achievements: PersonalAchievementId[], rewards: RewardState): DiscoveryUpdate[] {
  return MAP_REWARDS.flatMap(reward => {
    const achievement = achievements.includes(reward.goal);
    const appearance = rewards.unlocked.includes(reward.id) && !rewards.viewed?.includes(reward.id);
    return achievement || appearance ? [{ kind: "reward", id: reward.id, reward, achievement, appearance }] : [];
  });
}

export function statUpdates(distance: number, cities: CityProgress[], journeys: JourneyHistoryEntry[]): StatUpdate[] {
  const updates: StatUpdate[] = [];
  const { mostNewGround } = discoveryRecords(journeys);
  if (mostNewGround) updates.push({ kind: "record", id: "record:" + mostNewGround.journeyId, journey: mostNewGround });
  for (const level of WORLD_MILESTONE_TIERS) {
    if (level.thresholdKm > 0 && distance >= level.thresholdKm)
      updates.push({ kind: "level", id: "level:" + level.id, level });
  }
  for (const entry of cities) {
    for (const milestone of earnedCityMilestones(entry.city.id, entry.city.name, entry.distance))
      updates.push({ kind: "city", id: `city:${entry.city.id}:${milestone.id}`, milestone });
  }
  return updates;
}

function readSeen(key: string): string[] | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const ids = JSON.parse(raw);
  if (!Array.isArray(ids) || !ids.every(id => typeof id === "string"))
    throw new TypeError("Expected a list of reviewed discovery updates in local storage.");
  return ids;
}

/** Seed only after the account's first complete history and city evaluation. */
export function useStatUpdates(userId: string | null, ready: boolean, distance: number, cities: CityProgress[], journeys: JourneyHistoryEntry[]) {
  const key = userId ? "hecate:reviewed-stats:v1:" + userId : null;
  const [snapshot, setSnapshot] = useState<{ key: string; pending: StatUpdate[] } | null>(null);
  useEffect(() => {
    if (!key || !ready) return;
    const stats = statUpdates(distance, cities, journeys);
    const saved = readSeen(key);
    if (!saved) localStorage.setItem(key, JSON.stringify(stats.map(item => item.id)));
    setSnapshot({ key, pending: saved ? stats.filter(item => !saved.includes(item.id)) : [] });
  }, [key, ready, distance, cities, journeys]);

  function dismissStats(items: DiscoveryUpdate[]): void {
    if (!key || snapshot?.key !== key) return;
    const ids = new Set(readSeen(key));
    for (const item of items) if (item.kind !== "reward") ids.add(item.id);
    localStorage.setItem(key, JSON.stringify([...ids]));
    setSnapshot({ key, pending: snapshot.pending.filter(item => !ids.has(item.id)) });
  }

  return { pendingStats: snapshot?.key === key ? snapshot.pending : [], dismissStats };
}
