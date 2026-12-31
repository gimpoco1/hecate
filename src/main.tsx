import i18n from "i18next";
import { Onboarding } from "./components/Onboarding";
import { t } from "./i18n";
import { errorDiagnostic } from "./diagnostics";
import { lazy, StrictMode, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { initializeNativeAuthLinks, initializeWebAuth, isSignInCancellation } from "./auth";
import { isLeaderboardPath, shouldRedirectBrowserToLeaderboard } from "./routes";
import { isLeaderboardBrowserHandoff, type ChooseLeaderboardBrowserAccount } from "./leaderboardBrowserAuth";
import { LeaderboardAccountChooser } from "./components/LeaderboardAccountChooser";
import "./styles.css";
import { initializeAppearance } from "./appearance";
import { preloadMapStyle } from "./mapStyle";

initializeAppearance();

// Modal focus and emulated hover can persist after a touch on iOS.
document.addEventListener("pointerdown", event => {
  document.documentElement.toggleAttribute("data-touch", event.pointerType === "touch");
}, true);
document.addEventListener("keydown", () => document.documentElement.removeAttribute("data-touch"), true);

const nativePlatform = Capacitor.isNativePlatform();
document.documentElement.dataset.platform = Capacitor.getPlatform();
const redirectingBrowser = shouldRedirectBrowserToLeaderboard(
  window.location.pathname,
  nativePlatform,
  import.meta.env.DEV,
);
if (redirectingBrowser) {
  window.location.replace(`/leaderboard${window.location.search}${window.location.hash}`);
}

const browserHandoff = !nativePlatform && isLeaderboardBrowserHandoff(window.location);
const leaderboardRoute = !nativePlatform && (
  redirectingBrowser || browserHandoff || isLeaderboardPath(window.location.pathname) ||
  window.location.pathname === "/auth/callback" || window.location.pathname === "/auth/web-callback"
);
const WebLeaderboard = lazy(() => import("./components/WebLeaderboard").then(module => ({ default: module.WebLeaderboard })));
const App = lazy(() => import("./App"));

if (!leaderboardRoute) void preloadMapStyle().catch(() => undefined);

function translateDocument(): void {
  document.title = leaderboardRoute ? t("Hecate — Discovery leaderboard") : t("Hecate — Discover your world");
  document.querySelector('meta[name="description"]')?.setAttribute("content", leaderboardRoute
    ? t("See which Hecate explorers have uncovered the most new ground, overall and city by city.")
    : t("Track your walks, reveal new ground, and discover your world with Hecate."));
}
translateDocument();
i18n.on("languageChanged", translateDocument);

const root = createRoot(document.getElementById("root")!);

function renderLeaderboard(chooser: ReactNode): void {
  const openRanking = !chooser && new URLSearchParams(window.location.search).get("join") === "1";
  root.render(
    <StrictMode>
      <Suspense fallback={null}><WebLeaderboard openRanking={openRanking} /></Suspense>
      {chooser}
    </StrictMode>,
  );
}

function renderExperience(): void {
  if (leaderboardRoute) {
    renderLeaderboard(null);
    return;
  }
  root.render(<StrictMode><Suspense fallback={null}><Onboarding><App /></Onboarding></Suspense></StrictMode>);
}

const chooseLeaderboardAccount: ChooseLeaderboardBrowserAccount = account =>
  new Promise(resolve => renderLeaderboard(<LeaderboardAccountChooser account={account} onChoose={resolve} />));

void initializeWebAuth(chooseLeaderboardAccount).then(renderExperience).catch((error: Error) => {
  if (isSignInCancellation(error)) {
    renderExperience();
    return;
  }
  const retryUrl = browserHandoff ? `/leaderboard${window.location.hash}` : "/leaderboard";
  root.render(
    <main className="leaderboard-page">
      <section className="leaderboard-auth-card">
        <p role="alert">{error.message}</p>
        <a className="leaderboard-primary-button" href={retryUrl} data-testid="auth-retry">
          {browserHandoff ? t("Open the public leaderboard") : t("Return to Hecate and try again")}
        </a>
      </section>
    </main>,
  );
});
void initializeNativeAuthLinks().catch((error: Error) => {
  console.error("Could not initialize native authentication", { error: errorDiagnostic(error) });
  window.dispatchEvent(new CustomEvent("hecate:auth-error", { detail: error.message }));
});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", async () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      await registration.update();
    } catch (error) {
      console.error("Service worker registration failed", errorDiagnostic(error));
    }
  });
}
