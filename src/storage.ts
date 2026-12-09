import { t } from "./i18n";
import { errorDiagnostic } from "./diagnostics";
import { Capacitor } from "@capacitor/core";
import { persistentStorage } from "./persistentStorage";
import { loadStoredWalkPoints, loadStoredCells, loadStoredCities, parseStoredCity } from "./discoveryStorage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { discoveryCellsFromPoints, mergeDiscoveryCells } from "./geo";
import type { CityBoundary } from "./city";
import type { Coordinate, DiscoveryCell, PendingWalk } from "./types";

type SyncedDiscovery = { points: Coordinate[]; cells: DiscoveryCell[] };

export async function loadDiscoveredCities(expectedUserId: string): Promise<CityBoundary[]> {
  if (!supabase || !await hasExpectedSession(expectedUserId)) return [];
  return loadStoredCities(supabase);
}

export async function syncDiscoveredCity(city: CityBoundary, expectedUserId: string) {
  if (!supabase) return;
  if (!await hasExpectedSession(expectedUserId)) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from("discovered_cities").upsert({
    user_id: expectedUserId,
    city_id: city.id,
    name: city.name,
    geometry: city.geometry,
    first_discovered_at: city.firstDiscoveredAt ? new Date(city.firstDiscoveredAt).toISOString() : now,
    last_discovered_at: city.lastDiscoveredAt ? new Date(city.lastDiscoveredAt).toISOString() : now,
  }, { onConflict: "user_id,city_id" });
  if (error) throw error;
}

export async function replaceDiscoveredCities(oldCityIds: string[], city: CityBoundary, expectedUserId: string) {
  const obsoleteIds = oldCityIds.filter(id => id !== city.id);
  if (!supabase || !obsoleteIds.length || !await hasExpectedSession(expectedUserId)) return;
  await syncDiscoveredCity(city, expectedUserId);
  if (!await hasExpectedSession(expectedUserId)) return;
  const { error } = await supabase.from("discovered_cities")
    .delete()
    .eq("user_id", expectedUserId)
    .in("city_id", obsoleteIds);
  if (error) throw error;
}

const LEGACY_DISCOVERY_KEYS = [
  "hecate:discovery-points:v1",
  "hecate:discovery-cells:v1",
  "hecate:active-walk:v1",
  "hecate:walk-outbox:v1",
  "hecate:city-boundary:v1",
  "unfold:discovery-points:v1",
];

// Remove discovery data written by versions that predated account-only storage.
export function purgeLegacyDiscoveryCache() {
  try {
    LEGACY_DISCOVERY_KEYS.forEach(key => localStorage.removeItem(key));
  } catch {
    // Some privacy modes disable Web Storage; account-backed discovery still works.
  }
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSyncConfigured = Boolean(supabaseUrl && supabaseKey);
export const supabase: SupabaseClient | null = isSyncConfigured
  ? createClient(supabaseUrl!, supabaseKey!, { auth: { persistSession: true, autoRefreshToken: !Capacitor.isNativePlatform(), flowType: "pkce", detectSessionInUrl: false, storage: Capacitor.isNativePlatform() ? persistentStorage : undefined } })
  : null;

async function hasExpectedSession(expectedUserId: string) {
  if (!supabase) return false;
  // The database still authorizes every request with RLS. For client-side
  // account-race protection, the locally restored session is sufficient and
  // avoids an extra /auth/v1/user request before each data operation.
  const { data: { session }, error } = await supabase.auth.getSession();
  return !error && session?.user.id === expectedUserId;
}

let uploadedCellUser: string | null = null;
let uploadedCellKeys = new Set<string>();

function rememberSyncedCells(userId: string, cells: DiscoveryCell[]) {
  if (uploadedCellUser !== userId) {
    uploadedCellUser = userId;
    uploadedCellKeys = new Set();
  }
  cells.forEach(cell => uploadedCellKeys.add(`${cell.z}/${cell.x}/${cell.y}`));
}

export async function syncDiscoveryCells(cells: DiscoveryCell[], expectedUserId: string) {
  if (!supabase || cells.length === 0) return;
  if (!await hasExpectedSession(expectedUserId)) return;
  if (uploadedCellUser !== expectedUserId) rememberSyncedCells(expectedUserId, []);

  const unsynced = cells.filter(cell => !uploadedCellKeys.has(`${cell.z}/${cell.x}/${cell.y}`));
  for (let offset = 0; offset < unsynced.length; offset += 1_000) {
    const batch = unsynced.slice(offset, offset + 1_000);
    const rows = batch.map(cell => ({
      user_id: expectedUserId,
      cell_z: cell.z,
      cell_x: cell.x,
      cell_y: cell.y,
      first_discovered_at: new Date(cell.discoveredAt).toISOString(),
    }));
    const { error } = await supabase.from("discovery_cells").upsert(rows, {
      onConflict: "user_id,cell_z,cell_x,cell_y",
      ignoreDuplicates: true,
    });
    if (error) throw error;
    batch.forEach(cell => uploadedCellKeys.add(`${cell.z}/${cell.x}/${cell.y}`));
  }
}

export async function saveCompletedWalk(walk: PendingWalk, expectedUserId: string) {
  if (!supabase || walk.points.length < 2) return;
  if (!await hasExpectedSession(expectedUserId)) throw new Error(t("The signed-in account changed before the walk could be saved"));
  const { error } = await supabase.rpc("save_walk", {
    p_walk_id: walk.id,
    p_started_at: new Date(walk.startedAt).toISOString(),
    p_finished_at: new Date(walk.finishedAt).toISOString(),
    p_coordinates: walk.points.map(point => [point.lng, point.lat]),
    p_point_count: walk.points.length,
    p_achievement_eligible: walk.achievementEligible !== false,
  });
  if (error) throw error;
}

async function discoverySessionForUser(expectedUserId: string): Promise<{ client: SupabaseClient; accessToken: string }> {
  if (!supabase) throw new Error("Cannot load discovery history: Supabase is not configured.");
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (session?.user.id !== expectedUserId)
    throw new Error("Cannot load discovery history: the signed-in session does not match the requested account.");
  return { client: supabase, accessToken: session.access_token };
}

export async function hasWalksSyncedSince(expectedUserId: string, publishedAt: string, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const { client } = await discoverySessionForUser(expectedUserId);
  signal.throwIfAborted();
  const { data, error } = await client.from("walks")
    .select("id")
    .eq("user_id", expectedUserId)
    .gt("created_at", publishedAt)
    .limit(1)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export type DiscoveredCityOption = {
  cityId: string;
  cityName: string;
  discoveredKm: number | null;
  distanceRevision: string | null;
  distanceCalculatedRevision: string | null;
  distanceCalculationVersion: number | null;
};

export async function loadCityDistanceInputs(expectedUserId: string, cityIds: string[], signal: AbortSignal): Promise<{ points: Coordinate[]; cities: CityBoundary[] }> {
  signal.throwIfAborted();
  if (!supabaseUrl || !supabaseKey) throw new Error(t("Hecate account sync is not configured"));
  const { accessToken } = await discoverySessionForUser(expectedUserId);
  const client = createClient(supabaseUrl, supabaseKey, { accessToken: () => Promise.resolve(accessToken) });
  const [points, cities] = await Promise.all([loadStoredWalkPoints(client, signal), loadSelectedCityBoundaries(expectedUserId, cityIds, signal)]);
  signal.throwIfAborted();
  return { points, cities };
}

/** Read the account's city index without downloading its boundaries or journeys. */
export async function loadDiscoveredCityOptions(expectedUserId: string, signal: AbortSignal): Promise<DiscoveredCityOption[]> {
  signal.throwIfAborted();
  const { client } = await discoverySessionForUser(expectedUserId);
  const pageSize = 500;
  const cities: DiscoveredCityOption[] = [];
  let cursor: string | null = null;
  for (;;) {
    signal.throwIfAborted();
    const request = client.from("discovered_cities")
      .select("city_id,name,discovered_km,distance_revision,distance_calculated_revision,distance_calculation_version")
      .eq("user_id", expectedUserId)
      .order("city_id")
      .limit(pageSize);
    if (cursor !== null) request.gt("city_id", cursor);
    let response = await request.abortSignal(signal);
    if (response.error) {
      signal.throwIfAborted();
      console.warn("Retrying the discovered city list", { error: errorDiagnostic(response.error) });
      response = await request;
    }
    const { data, error } = response;
    if (error) throw error;
    if (!Array.isArray(data)) throw new TypeError(t("The discovered-city page response must be an array."));
    for (const row of data) {
      if (typeof row?.city_id !== "string" || !row.city_id || typeof row.name !== "string" || !row.name.trim() ||
          (row.discovered_km !== null && (typeof row.discovered_km !== "number" || !Number.isFinite(row.discovered_km) || row.discovered_km < 0)) ||
          (row.distance_revision !== null && typeof row.distance_revision !== "string") ||
          (row.distance_calculated_revision !== null && typeof row.distance_calculated_revision !== "string") ||
          (row.distance_calculation_version !== null &&
            (!Number.isInteger(row.distance_calculation_version) || row.distance_calculation_version < 1))) {
        throw new TypeError(t("Discovery history contains an invalid city."));
      }
      cities.push({
        cityId: row.city_id,
        cityName: row.name,
        discoveredKm: row.discovered_km,
        distanceRevision: row.distance_revision,
        distanceCalculatedRevision: row.distance_calculated_revision,
        distanceCalculationVersion: row.distance_calculation_version,
      });
    }
    if (data.length < pageSize) return cities;
    cursor = cities[cities.length - 1].cityId;
  }
}

export async function loadSelectedCityBoundaries(expectedUserId: string, cityIds: string[], signal: AbortSignal | undefined): Promise<CityBoundary[]> {
  if (!cityIds.length) return [];
  const { client } = await discoverySessionForUser(expectedUserId);
  const cities: CityBoundary[] = [];
  for (let offset = 0; offset < cityIds.length; offset += 20) {
    signal?.throwIfAborted();
    const request = client.from("discovered_cities")
      .select("city_id,name,geometry,first_discovered_at,last_discovered_at")
      .eq("user_id", expectedUserId)
      .in("city_id", cityIds.slice(offset, offset + 20));
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (error) throw error;
    if (!Array.isArray(data)) throw new TypeError(t("The discovered-city page response must be an array."));
    cities.push(...data.map(parseStoredCity));
  }
  return cities;
}

export async function loadSyncedDiscovery(expectedUserId: string): Promise<SyncedDiscovery> {
  const { client } = await discoverySessionForUser(expectedUserId);
  const [walkPoints, cells] = await Promise.all([
    loadStoredWalkPoints(client),
    loadStoredCells(client),
  ]);
  rememberSyncedCells(expectedUserId, cells);
  return {
    points: walkPoints,
    cells: mergeDiscoveryCells(cells, discoveryCellsFromPoints(walkPoints)),
  };
}
