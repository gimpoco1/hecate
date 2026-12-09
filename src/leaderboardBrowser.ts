import { leaderboardCityHash, publicLeaderboardUrl } from "./routes";

export type LeaderboardDestination =
  | { view: "board"; cityName: string | null }
  | { view: "ranking" };

export function openPublicLeaderboard(destination: LeaderboardDestination): void {
  const suffix = destination.view === "ranking" ? "?join=1" : leaderboardCityHash(destination.cityName);
  window.open(publicLeaderboardUrl(window.location.origin) + suffix, "_blank", "noopener,noreferrer");
}
