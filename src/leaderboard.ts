import { t } from "./i18n";
import { LEADERBOARD_CALCULATION_VERSION, type LeaderboardCity } from "./leaderboardSnapshot";
export { leaderboardSnapshotFromDiscovery, leaderboardSnapshotForCities, refreshedPublishedSnapshot, LEADERBOARD_CALCULATION_VERSION, type LeaderboardCity, type LeaderboardSnapshot } from "./leaderboardSnapshot";
import { FunctionsHttpError, type User } from "@supabase/supabase-js";
import { isPersonalAchievementId, type PersonalAchievementId } from "./achievements";
import { canonicalCityForStoredBoundary } from "./city";
import { loadSelectedCityBoundaries, supabase } from "./storage";

export const LEADERBOARD_SNAPSHOT_CHANGED = "hecate:leaderboard-snapshot-changed";

export type LeaderboardEntry = {
  entryId: string
  displayName: string
  totalDiscoveredKm: number
  cityCount: number
  updatedAt: string
  cities: LeaderboardCity[]
  achievements: PersonalAchievementId[]
};

export type LeaderboardProfile = {
  entryId: string | null
  displayName: string
  displayNameChanges: number
};

type LeaderboardRow = {
  entry_id: string
  display_name: string
  total_discovered_km: number | string
  city_count: number
  updated_at: string
  calculation_version: number
  achievement_ids?: string[] | null
  leaderboard_city_stats?: Array<{
    city_id: string
    city_name: string
    discovered_km: number | string
    discovered_percentage: number | string
  }>
};

export type CityLeaderboardGroup = {
  cityId: string
  cityName: string
  totalDiscoveredKm: number
  explorers: Array<{
    entry: LeaderboardEntry
    city: LeaderboardCity
  }>
};

export type CityTreemapItem = CityLeaderboardGroup & {
  left: number
  top: number
  width: number
  height: number
};

export function displayNameForUser(user: User, publishedDisplayName?: string | null) {
  if (typeof publishedDisplayName === "string" && publishedDisplayName.trim()) {
    return publishedDisplayName.trim().slice(0, 30);
  }
  const metadataName = user.user_metadata?.full_name || user.user_metadata?.name;
  if (typeof metadataName === "string" && metadataName.trim()) return metadataName.trim().slice(0, 30);
  return user.email?.split("@")[0]?.slice(0, 30) || "Explorer";
}

export function mapLeaderboardRows(rows: LeaderboardRow[]): LeaderboardEntry[] {
  return rows.map(row => ({
    entryId: row.entry_id,
    displayName: row.display_name,
    totalDiscoveredKm: Number(row.total_discovered_km),
    cityCount: row.city_count,
    updatedAt: row.updated_at,
    cities: (row.leaderboard_city_stats ?? []).map(city => ({
      cityId: city.city_id,
      cityName: city.city_name,
      discoveredKm: Number(city.discovered_km),
      discoveredPercentage: Number(city.discovered_percentage),
    })),
    achievements: (row.achievement_ids ?? []).filter(isPersonalAchievementId),
  }));
}

export function rankedEntries(entries: LeaderboardEntry[], cityId: string | null) {
  return [...entries].sort((a, b) => {
    if (cityId) {
      const cityA = a.cities.find(city => city.cityId === cityId);
      const cityB = b.cities.find(city => city.cityId === cityId);
      const percentageDifference = (cityB?.discoveredPercentage ?? -1) - (cityA?.discoveredPercentage ?? -1);
      if (percentageDifference) return percentageDifference;
      const distanceDifference = (cityB?.discoveredKm ?? -1) - (cityA?.discoveredKm ?? -1);
      if (distanceDifference) return distanceDifference;
    }
    return b.totalDiscoveredKm - a.totalDiscoveredKm || a.displayName.localeCompare(b.displayName);
  });
}

export function cityLeaderboardGroups(entries: LeaderboardEntry[]): CityLeaderboardGroup[] {
  const groups = new Map<string, CityLeaderboardGroup>();
  entries.forEach(entry => entry.cities.forEach(city => {
    // A value that renders as 0 m is not a leaderboard result and should not
    // create an empty city tile.
    if (Math.round(city.discoveredKm * 1_000) === 0) return;
    const group = groups.get(city.cityId) ?? {
      cityId: city.cityId,
      cityName: city.cityName,
      totalDiscoveredKm: 0,
      explorers: [],
    };
    group.totalDiscoveredKm += city.discoveredKm;
    group.explorers.push({ entry, city });
    groups.set(city.cityId, group);
  }));

  return [...groups.values()]
    .map(group => ({
      ...group,
      explorers: group.explorers
        .sort((a, b) => b.city.discoveredKm - a.city.discoveredKm
          || b.city.discoveredPercentage - a.city.discoveredPercentage
          || a.entry.displayName.localeCompare(b.entry.displayName))
        .slice(0, 100),
    }))
    .sort((a, b) => b.totalDiscoveredKm - a.totalDiscoveredKm || a.cityName.localeCompare(b.cityName));
}

export function cityTreemapLayout(groups: CityLeaderboardGroup[]): CityTreemapItem[] {
  if (!groups.length) return [];
  const largestWeight = Math.sqrt(groups[0].totalDiscoveredKm);
  const weighted = groups.map(group => ({
    group,
    // A square-root scale keeps the ranking visible without letting one city
    // consume nearly the whole board. The floor keeps every tile comfortable
    // to read and tap.
    weight: Math.max(Math.sqrt(group.totalDiscoveredKm), largestWeight * 0.42, 0.001),
  }));
  const layout: CityTreemapItem[] = [];

  const place = (items: typeof weighted, left: number, top: number, width: number, height: number) => {
    if (items.length === 1) {
      layout.push({ ...items[0].group, left, top, width, height });
      return;
    }
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let splitAt = 1;
    let firstWeight = items[0].weight;
    let smallestDifference = Math.abs(total / 2 - firstWeight);
    for (let index = 2; index < items.length; index += 1) {
      const candidateWeight = firstWeight + items[index - 1].weight;
      const difference = Math.abs(total / 2 - candidateWeight);
      if (difference >= smallestDifference) break;
      firstWeight = candidateWeight;
      smallestDifference = difference;
      splitAt = index;
    }
    const ratio = firstWeight / total;
    if (width >= height) {
      const firstWidth = width * ratio;
      place(items.slice(0, splitAt), left, top, firstWidth, height);
      place(items.slice(splitAt), left + firstWidth, top, width - firstWidth, height);
    } else {
      const firstHeight = height * ratio;
      place(items.slice(0, splitAt), left, top, width, firstHeight);
      place(items.slice(splitAt), left, top + firstHeight, width, height - firstHeight);
    }
  };

  place(weighted, 0, 0, 100, 100);
  return layout;
}

export async function loadMyLeaderboardProfile(): Promise<LeaderboardProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_my_leaderboard_profile");
  if (error) throw error;
  if (data === null) return null;
  if (!responseObject(data) || typeof data.display_name !== "string" ||
      (data.entry_id !== null && typeof data.entry_id !== "string") ||
      typeof data.display_name_changes !== "number" ||
      !Number.isInteger(data.display_name_changes) || data.display_name_changes < 0) {
    throw new TypeError(t("The explorer profile response is invalid."));
  }
  return {
    entryId: data.entry_id,
    displayName: data.display_name,
    displayNameChanges: data.display_name_changes,
  };
}

export async function refreshPublishedLeaderboardSnapshot(userId: string) {
  if (!supabase) return false;
  const profile = await loadMyLeaderboardProfile();
  if (!profile?.entryId) return false;

  const publishedEntry = await loadLeaderboardEntry(profile.entryId);
  if (!publishedEntry) return false;
  await publishLeaderboardCities(publishedEntry.displayName, publishedEntry.cities.map(city => city.cityId), Intl.DateTimeFormat().resolvedOptions().timeZone, userId);
  return true;
}

export async function publishLeaderboardSnapshot(displayName: string, cityIds: string[], expectedUserId: string): Promise<void> {
  // The publishing service resolves old municipality boundaries to their metro regions.
  const municipalityIds = cityIds.filter(id => !id.startsWith("region:"));
  const boundaries = await loadSelectedCityBoundaries(expectedUserId, municipalityIds, undefined);
  const canonicalCities = await Promise.all(boundaries.map(canonicalCityForStoredBoundary));
  const canonicalIds = new Map(boundaries.map((city, index) => [city.id, canonicalCities[index].id]));
  const selection = [...new Set(cityIds.map(id => canonicalIds.get(id) ?? id))];
  await publishLeaderboardCities(displayName, selection, Intl.DateTimeFormat().resolvedOptions().timeZone, expectedUserId);
}

async function publishLeaderboardCities(displayName: string, cityIds: string[], timeZone: string, expectedUserId: string): Promise<void> {
  if (!supabase) throw new Error(t("Hecate account sync is not configured"));
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session || session.user.id !== expectedUserId) throw new Error(t("The signed-in account changed before publishing. Sign in again and retry."));
  const { error } = await supabase.functions.invoke("publish-leaderboard", {
    headers: { Authorization: `Bearer ${session.access_token}` },
    body: { displayName: displayName.trim(), cityIds, timeZone },
  });
  if (error instanceof FunctionsHttpError) {
    const response: unknown = await error.context.json();
    if (response && typeof response === "object" && "error" in response && typeof response.error === "string") {
      throw new Error(response.error);
    }
  }
  if (error) throw error;
  window.dispatchEvent(new Event(LEADERBOARD_SNAPSHOT_CHANGED));
}

export async function unpublishLeaderboardSnapshot() {
  if (!supabase) return;
  const { error } = await supabase.rpc("unpublish_leaderboard_snapshot");
  if (error) throw error;
  window.dispatchEvent(new Event(LEADERBOARD_SNAPSHOT_CHANGED));
}

export type LeaderboardCitySummary = CityLeaderboardGroup & { explorerCount: number };

function responseObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function responseNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new TypeError(t("The leaderboard returned an invalid number."));
  return value;
}

type LeaderboardCityStanding = { cityName: string; rank: number | null };
const MINIMUM_CITY_RANK_DISTANCE_KM = 0.0005;

export async function hasPublishedLeaderboardCities(entryId: string, signal: AbortSignal): Promise<boolean> {
  if (!supabase) throw new Error(t("Hecate account sync is not configured"));
  const { data: city, error } = await supabase.from("leaderboard_city_stats")
    .select("entry_id,leaderboard_entries!inner()")
    .eq("entry_id", entryId)
    .eq("leaderboard_entries.calculation_version", LEADERBOARD_CALCULATION_VERSION)
    .gte("discovered_km", MINIMUM_CITY_RANK_DISTANCE_KM)
    .limit(1)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  if (city === null) return false;
  if (city.entry_id !== entryId) throw new TypeError(t("The leaderboard returned an invalid explorer."));
  return true;
}

function parseLeaderboardCityName(name: string | null): string {
  if (typeof name !== "string" || !name.trim()) {
    throw new TypeError(t("The leaderboard returned an invalid city summary."));
  }
  return name;
}

export async function loadLeaderboardCityName(cityId: string, signal: AbortSignal): Promise<string | null> {
  if (!supabase) throw new Error(t("Hecate account sync is not configured"));

  // The public city board uses the minimum name across eligible entries.
  const { data: city, error } = await supabase.from("leaderboard_city_stats")
    .select("city_name,leaderboard_entries!inner()")
    .eq("city_id", cityId)
    .eq("leaderboard_entries.calculation_version", LEADERBOARD_CALCULATION_VERSION)
    .gte("discovered_km", MINIMUM_CITY_RANK_DISTANCE_KM)
    .order("city_name", { ascending: true })
    .limit(1)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return city === null ? null : parseLeaderboardCityName(city.city_name);
}

export async function loadLeaderboardCityStanding(entryId: string, cityId: string, signal: AbortSignal): Promise<LeaderboardCityStanding | null> {
  if (!supabase) throw new Error(t("Hecate account sync is not configured"));

  // A published city can be shared even when it is ineligible for a rank.
  const { data: city, error: cityError } = await supabase.from("leaderboard_city_stats")
    .select("city_name,discovered_km,leaderboard_entries!inner(calculation_version)")
    .eq("entry_id", entryId)
    .eq("city_id", cityId)
    .abortSignal(signal)
    .maybeSingle();
  if (cityError) throw cityError;
  if (city === null) return null;
  const cityName = parseLeaderboardCityName(city.city_name);
  const discoveredKm = responseNumber(city.discovered_km);
  const entry: unknown = city.leaderboard_entries;
  if (!responseObject(entry) || typeof entry.calculation_version !== "number") {
    throw new TypeError(t("The leaderboard returned an invalid explorer."));
  }
  if (entry.calculation_version !== LEADERBOARD_CALCULATION_VERSION || discoveredKm < MINIMUM_CITY_RANK_DISTANCE_KM) {
    return { cityName, rank: null };
  }

  // The API rounds serialized distances. Keep ordering on the server at full precision.
  const pageSize = 500;
  for (let offset = 0; ; ) {
    const { data: entries, error } = await supabase.from("leaderboard_city_stats")
      .select("entry_id,leaderboard_entries!inner()")
      .eq("city_id", cityId)
      .eq("leaderboard_entries.calculation_version", LEADERBOARD_CALCULATION_VERSION)
      .gte("discovered_km", MINIMUM_CITY_RANK_DISTANCE_KM)
      .order("discovered_km", { ascending: false })
      .order("discovered_percentage", { ascending: false })
      .order("entry_id", { ascending: true })
      .range(offset, offset + pageSize - 1)
      .abortSignal(signal);
    if (error) throw error;
    if (!Array.isArray(entries) || entries.some(entry => !responseObject(entry) || typeof entry.entry_id !== "string")) {
      throw new TypeError(t("The leaderboard returned an invalid explorer."));
    }
    if (entries.length === 0) return { cityName, rank: null };
    const index = entries.findIndex(entry => entry.entry_id === entryId);
    if (index >= 0) return { cityName, rank: offset + index + 1 };
    offset += entries.length;
  }
}

function parseExplorer(value: unknown, cityId: string, cityName: string): CityLeaderboardGroup["explorers"][number] {
  if (!responseObject(value) || typeof value.entry_id !== "string" || typeof value.display_name !== "string" ||
      typeof value.updated_at !== "string" || !Array.isArray(value.achievement_ids)) throw new TypeError(t("The leaderboard returned an invalid explorer."));
  const city: LeaderboardCity = { cityId, cityName, discoveredKm: responseNumber(value.discovered_km),
    discoveredPercentage: responseNumber(value.discovered_percentage) };
  return { city, entry: { entryId: value.entry_id, displayName: value.display_name,
    totalDiscoveredKm: responseNumber(value.total_discovered_km), cityCount: responseNumber(value.city_count),
    updatedAt: value.updated_at, cities: [city], achievements: value.achievement_ids.filter(isPersonalAchievementId) } };
}

export async function loadLeaderboardCities(offset: number, citySlug: string | null): Promise<LeaderboardCitySummary[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("get_leaderboard_city_page", { p_offset: offset, p_limit: 50, p_city_slug: citySlug });
  if (error) throw error;
  if (!Array.isArray(data)) throw new TypeError(t("The leaderboard city response must be an array."));
  return data.map((value: unknown): LeaderboardCitySummary => {
    if (!responseObject(value) || typeof value.city_id !== "string" || typeof value.city_name !== "string" || !Array.isArray(value.leaders)) {
      throw new TypeError(t("The leaderboard returned an invalid city summary."));
    }
    const cityId = value.city_id;
    const cityName = value.city_name;
    return { cityId, cityName, totalDiscoveredKm: responseNumber(value.total_discovered_km), explorerCount: responseNumber(value.explorer_count),
      explorers: value.leaders.map((leader: unknown) => parseExplorer(leader, cityId, cityName)) };
  });
}

export async function loadCityExplorers(city: { cityId: string; cityName: string }, offset: number): Promise<CityLeaderboardGroup["explorers"]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("get_leaderboard_city_explorers", { p_city_id: city.cityId, p_offset: offset, p_limit: 50 });
  if (error) throw error;
  if (!Array.isArray(data)) throw new TypeError(t("The city explorer response must be an array."));
  return data.map((value: unknown) => parseExplorer(value, city.cityId, city.cityName));
}

export async function loadLeaderboardEntry(entryId: string): Promise<LeaderboardEntry | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("leaderboard_entries")
    .select("entry_id,display_name,total_discovered_km,city_count,updated_at,calculation_version,achievement_ids,leaderboard_city_stats(city_id,city_name,discovered_km,discovered_percentage)")
    .eq("entry_id", entryId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!responseObject(data) || !Array.isArray(data.leaderboard_city_stats)) throw new TypeError(t("The explorer profile response is invalid."));
  const entry = parseExplorer({ ...data, discovered_km: 0, discovered_percentage: 0 }, "", "").entry;
  const cities = data.leaderboard_city_stats.map((value: unknown): LeaderboardCity => {
    if (!responseObject(value) || typeof value.city_id !== "string" || typeof value.city_name !== "string") throw new TypeError(t("The explorer city response is invalid."));
    return { cityId: value.city_id, cityName: value.city_name, discoveredKm: responseNumber(value.discovered_km), discoveredPercentage: responseNumber(value.discovered_percentage) };
  });
  return { ...entry, cities };
}
