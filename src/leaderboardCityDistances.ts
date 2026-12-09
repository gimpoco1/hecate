import { canonicalCityForStoredBoundary } from "./city";
import { errorDiagnostic } from "./diagnostics";
import { t } from "./i18n";
import { LEADERBOARD_CALCULATION_VERSION } from "./leaderboardSnapshot";
import type { CityDistance, CityDistanceRequest } from "./leaderboardCityDistances.worker";
import { loadCityDistanceInputs, loadDiscoveredCityOptions, supabase, type DiscoveredCityOption } from "./storage";

export function needsCityDistanceRefresh(city: DiscoveredCityOption): boolean {
  const version = city.distanceCalculationVersion ?? 0;
  return version <= LEADERBOARD_CALCULATION_VERSION && (
    city.discoveredKm === null || version < LEADERBOARD_CALCULATION_VERSION ||
    city.distanceRevision !== city.distanceCalculatedRevision
  );
}

async function calculateCityDistances(userId: string, cityIds: string[], signal: AbortSignal): Promise<CityDistance[]> {
  const { points, cities } = await loadCityDistanceInputs(userId, cityIds, signal);
  const boundaries = await Promise.all(cities.map(canonicalCityForStoredBoundary));
  signal.throwIfAborted();
  const worker = new Worker(new URL("./leaderboardCityDistances.worker.ts", import.meta.url), { type: "module" });
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<CityDistance[]>((resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener("abort", onAbort, { once: true });
      worker.onmessage = (event: MessageEvent<CityDistance[]>) => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      const request: CityDistanceRequest = { points, cities: cities.map((city, index) => ({ cityId: city.id, boundary: boundaries[index] })) };
      worker.postMessage(request);
    });
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
    worker.terminate();
  }
}

export async function refreshLeaderboardCityDistances(
  userId: string,
  initialCities: DiscoveredCityOption[],
  signal: AbortSignal,
): Promise<DiscoveredCityOption[]> {
  if (!supabase) throw new Error(t("Hecate account sync is not configured"));
  let cities = initialCities;
  for (let attempt = 1; attempt <= 2; attempt++) {
    signal.throwIfAborted();
    const pending = cities.filter(needsCityDistanceRefresh);
    if (!pending.length) return cities;

    const distances = await calculateCityDistances(userId, pending.map(city => city.cityId), signal);
    const revisions = new Map(pending.map(city => [city.cityId, city.distanceRevision]));
    const request = supabase.rpc("save_my_leaderboard_city_distances", {
      p_user_id: userId,
      p_calculation_version: LEADERBOARD_CALCULATION_VERSION,
      p_distances: distances.map(city => ({
        city_id: city.cityId,
        revision: revisions.get(city.cityId),
        discovered_km: city.discoveredKm,
      })),
    }).abortSignal(signal);
    let response = await request;
    if (response.error) {
      signal.throwIfAborted();
      console.warn("Retrying the private city distance save", { error: errorDiagnostic(response.error) });
      response = await request;
    }
    const { data: saved, error } = response;
    if (error) throw error;
    if (typeof saved !== "number" || !Number.isInteger(saved) || saved < 0 || saved > pending.length) {
      throw new TypeError(t("The leaderboard returned an invalid city summary."));
    }
    signal.throwIfAborted();
    if (saved === pending.length) {
      const byCity = new Map(distances.map(city => [city.cityId, city.discoveredKm]));
      return cities.map(city => {
        const discoveredKm = byCity.get(city.cityId);
        return discoveredKm === undefined ? city : {
          ...city,
          discoveredKm,
          distanceCalculatedRevision: city.distanceRevision,
          distanceCalculationVersion: LEADERBOARD_CALCULATION_VERSION,
        };
      });
    }
    cities = await loadDiscoveredCityOptions(userId, signal);
  }
  if (cities.every(city => !needsCityDistanceRefresh(city))) return cities;
  throw new Error(t("City distances changed while loading. Try again."));
}
