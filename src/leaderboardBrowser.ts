import { AppLauncher } from "@capacitor/app-launcher";
import { Capacitor } from "@capacitor/core";
import { nativeLeaderboardBrowserUrl } from "./leaderboardBrowserAuth";
import { hostedLeaderboardUrl, leaderboardCityHash, publicLeaderboardUrl } from "./routes";

export type LeaderboardDestination =
  | { view: "board"; cityName: string | null }
  | { view: "ranking" };

function leaderboardBrowserDestination(destination: LeaderboardDestination, base: string): URL {
  const suffix = destination.view === "ranking" ? "?join=1" : leaderboardCityHash(destination.cityName);
  return new URL(base + suffix);
}

async function openNativeBrowser(url: string): Promise<void> {
  const { completed } = await AppLauncher.openUrl({ url });
  if (!completed) throw new Error("The system could not open the leaderboard browser.");
}

export async function openLeaderboardWithSession(destination: LeaderboardDestination): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const url = await nativeLeaderboardBrowserUrl(leaderboardBrowserDestination(destination, hostedLeaderboardUrl()));
    await openNativeBrowser(url);
    return;
  }
  await openPublicLeaderboard(destination);
}

export async function openPublicLeaderboard(destination: LeaderboardDestination): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await openNativeBrowser(leaderboardBrowserDestination(destination, hostedLeaderboardUrl()).href);
    return;
  }
  const url = leaderboardBrowserDestination(destination, publicLeaderboardUrl(window.location.origin));
  window.open(url.href, "_blank", "noopener,noreferrer");
}
