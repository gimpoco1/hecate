import { AppLauncher } from "@capacitor/app-launcher";
import { Capacitor } from "@capacitor/core";
import { nativeLeaderboardBrowserUrl } from "./leaderboardBrowserAuth";
import { hostedLeaderboardUrl, leaderboardCityHash, publicLeaderboardUrl } from "./routes";

export type LeaderboardDestination =
  | { view: "board"; cityName: string | null }
  | { view: "ranking" };

export async function openPublicLeaderboard(destination: LeaderboardDestination): Promise<void> {
  const suffix = destination.view === "ranking" ? "?join=1" : leaderboardCityHash(destination.cityName);
  if (Capacitor.isNativePlatform()) {
    const url = await nativeLeaderboardBrowserUrl(new URL(hostedLeaderboardUrl() + suffix));
    const { completed } = await AppLauncher.openUrl({ url });
    if (!completed) throw new Error("The system could not open the leaderboard browser.");
    return;
  }
  window.open(publicLeaderboardUrl(window.location.origin) + suffix, "_blank", "noopener,noreferrer");
}
