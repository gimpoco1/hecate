import { mdiAlertCircle } from "@mdi/js";
import { useEffect, useState } from "react";
import { errorDiagnostic } from "../diagnostics";
import { formatNumber, t, useAppTranslation } from "../i18n";
import { hasPublishedLeaderboardCities, LEADERBOARD_SNAPSHOT_CHANGED, loadLeaderboardCityName, loadLeaderboardCityStanding, loadMyLeaderboardProfile } from "../leaderboard";
import type { LeaderboardDestination } from "../leaderboardBrowser";
import { LeaderboardIcon } from "./Icons";

type MapLeaderboardStatus = { joined: boolean; hasPublishedCities: boolean; cityShared: boolean; cityName: string | null; rank: number | null };

async function loadMapLeaderboardStatus(cityId: string | null, signal: AbortSignal): Promise<MapLeaderboardStatus> {
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    try {
      const profile = await loadMyLeaderboardProfile();
      signal.throwIfAborted();
      const entryId = profile?.entryId ?? null;
      const cityStanding = entryId && cityId ? await loadLeaderboardCityStanding(entryId, cityId, signal) : null;
      const rank = cityStanding?.rank ?? null;
      const hasPublishedCities = rank !== null || Boolean(entryId && cityId && await hasPublishedLeaderboardCities(entryId, signal));
      const cityName = rank !== null && cityStanding ? cityStanding.cityName :
        hasPublishedCities && cityId ? await loadLeaderboardCityName(cityId, signal) : null;
      return { joined: entryId !== null, hasPublishedCities, cityShared: cityStanding !== null, cityName, rank };
    } catch (error) {
      if (signal.aborted || attempt >= 2) throw error;
      console.warn("Retrying the map leaderboard lookup", { cityId, attempt, error: errorDiagnostic(error) });
      await new Promise<void>(resolve => window.setTimeout(resolve, 300));
    }
  }
}

export function MapLeaderboardButton({ userId, cityId, hasCityDiscoveries, onOpen }: {
  userId: string | null;
  cityId: string | null;
  hasCityDiscoveries: boolean;
  onOpen: (destination: LeaderboardDestination) => void;
}) {
  useAppTranslation();
  const [status, setStatus] = useState<(MapLeaderboardStatus & { userId: string; cityId: string | null }) | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let request: AbortController | null = null;
    const refresh = (): void => {
      if (!active || document.visibilityState === "hidden") return;
      request?.abort();
      const next = new AbortController();
      request = next;
      void loadMapLeaderboardStatus(cityId, next.signal).then(result => {
        if (!next.signal.aborted) setStatus({ userId, cityId, ...result });
      }).catch(error => {
        if (next.signal.aborted) return;
        setStatus(null);
        console.error("Could not check the map leaderboard", { cityId, error: errorDiagnostic(error) });
      });
    };

    refresh();
    window.addEventListener(LEADERBOARD_SNAPSHOT_CHANGED, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      request?.abort();
      window.removeEventListener(LEADERBOARD_SNAPSHOT_CHANGED, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [userId, cityId]);

  const currentStatus = status?.userId === userId ? status : null;
  const cityStatus = cityId && currentStatus?.cityId === cityId ? currentStatus : null;
  const cityName = cityStatus?.cityName ?? null;
  const cityRank = cityStatus?.rank ?? null;
  const join = userId === null || currentStatus?.joined === false;
  const unranked = hasCityDiscoveries && cityStatus?.hasPublishedCities === true && !cityStatus.cityShared;
  const label = unranked ? t("Unranked in this city") : t("Leaderboard");
  const rank = cityRank === null ? "" : formatNumber(cityRank, 0);

  return (
    <button
      type="button"
      className="map-leaderboard"
      data-testid="map-leaderboard-open"
      aria-label={rank && cityName ? t("You’re #{{rank}} in {{city}}. Open city leaderboard.", { rank, city: cityName }) : label}
      onClick={() => onOpen(join || unranked ? { view: "ranking" } : { view: "board", cityName })}
    >
      <span className="map-leaderboard__mark" aria-hidden="true">
        <LeaderboardIcon size={16} />
        {unranked && (
          <span className="map-leaderboard__warning">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d={mdiAlertCircle} /></svg>
          </span>
        )}
      </span>
      <span className="map-leaderboard__copy">
        <strong>{rank ? t("#{{rank}}", { rank }) : label}</strong>
        {rank && <small>{cityName}</small>}
      </span>
    </button>
  );
}
