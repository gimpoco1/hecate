import type { DiscoveryJourneyMetric } from "./geo";
import { journeyWeekStart, shiftJourneyDay } from "./journeyHistory";

export type JourneyActivityTotals = {
  discoveryRatio: number | null;
  journeyCount: number;
  travelledKm: number;
  newGroundKm: number;
  durationMs: number;
};

export type WeeklyJourneyActivity = JourneyActivityTotals & {
  activeDays: number;
  days: { startedAt: number; journeyCount: number; travelledKm: number; newGroundKm: number }[];
};

/** Aggregate the supplied journeys so day and week summaries use identical metrics. */
export function journeyActivityTotals(journeys: DiscoveryJourneyMetric[]): JourneyActivityTotals {
  const travelledKm = journeys.reduce((total, journey) => total + journey.travelledKm, 0);
  const newGroundKm = journeys.reduce((total, journey) => total + journey.newGroundKm, 0);
  return {
    journeyCount: journeys.length, travelledKm, newGroundKm,
    durationMs: journeys.reduce((total, journey) => total + Math.max(0, journey.finishedAt - journey.startedAt), 0),
    discoveryRatio: travelledKm > 0 ? Math.min(1, newGroundKm / travelledKm) : null,
  };
}

/** Use local Monday–Sunday dates and the same finish-date attribution as the drawer totals. */
export function weeklyJourneyActivity(journeys: DiscoveryJourneyMetric[], now: number): WeeklyJourneyActivity {
  const weekStart = journeyWeekStart(now);
  const weekEnd = shiftJourneyDay(weekStart, 7);
  const week = journeys.filter(journey => journey.finishedAt >= weekStart && journey.finishedAt < weekEnd);
  const days = dailyJourneyActivity(week.filter(journey => journey.travelledKm > 0), weekStart, 7);
  return {
    ...journeyActivityTotals(week),
    activeDays: days.filter(day => day.travelledKm > 0).length,
    days,
  };
}

/** Bucket by local calendar date, including days that cross a daylight saving transition. */
export function dailyJourneyActivity(journeys: DiscoveryJourneyMetric[], start: number, count: number): WeeklyJourneyActivity["days"] {
  const buckets = new Map<number, DiscoveryJourneyMetric[]>();
  for (const journey of journeys) {
    const date = new Date(journey.finishedAt);
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const bucket = buckets.get(day);
    if (bucket) bucket.push(journey);
    else buckets.set(day, [journey]);
  }
  return Array.from({ length: count }, (_, index) => {
    const startedAt = shiftJourneyDay(start, index);
    const { journeyCount, travelledKm, newGroundKm } = journeyActivityTotals(buckets.get(startedAt) ?? []);
    return { startedAt, journeyCount, travelledKm, newGroundKm };
  });
}
