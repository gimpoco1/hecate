import { useEdgeSwipeBack } from "../edgeSwipeBack";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { resetGuideMotion } from "../guideMotion";
import { resetOnboardingTour } from "../onboardingTour";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, useAppTranslation } from "../i18n";
import { GuideMotionButton } from "./GuideMotionButton";
import { useGuideMotion } from "../guideMotion";
import { HecateMark } from "./Icons";
import { IntroArtwork, type IntroArtworkKind } from "./IntroArtwork";
import { OnboardingLocationContext } from "../onboardingLocation";
import type { Coordinate } from "../types";
import { acquireForegroundLocation, requestForegroundLocationPermission, readForegroundLocationPermission, openLocationSettings } from "../location";
import { errorDiagnostic } from "../diagnostics";
import "./Onboarding.css";

const COMPLETION_KEY = "hecate.onboarding.v1";
const RESTART_EVENT = "hecate:restart-onboarding";

export function restartOnboarding(): void {
  resetOnboardingTour();
  resetGuideMotion();
  localStorage.removeItem(COMPLETION_KEY);
  window.dispatchEvent(new Event(RESTART_EVENT));
}
const pages = [
  { kind: "discover", title: "Discover your world", description: "Explore on foot or by bike. Reveal new streets with every journey.", caption: "Sign in to start discovering" },
  { kind: "location", title: "Find your starting point", description: "See where you are and record the journeys you choose to start.", caption: "Optional. You choose when to record." },
] as const satisfies readonly { kind: IntroArtworkKind; title: string; description: string; caption: string }[];

export function Onboarding({ children }: { children: ReactNode }) {
  useAppTranslation();
  useEdgeSwipeBack();
  const motionControls = useGuideMotion();
  const nativeApp = Capacitor.isNativePlatform();
  const [complete, setComplete] = useState(() => localStorage.getItem(COMPLETION_KEY) === "complete");
  const [step, setStep] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [checkingPermission, setCheckingPermission] = useState(false);
  const [initialLocation, setInitialLocation] = useState<Coordinate | undefined>();
  const [locationResult, setLocationResult] = useState<boolean | null>(null);
  const [permissionError, setPermissionError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const restart = (): void => {
      setStep(0);
      setCheckingPermission(false);
      setRequesting(false);
      setInitialLocation(undefined);
      setLocationResult(null);
      setPermissionError("");
      setComplete(false);
    };
    window.addEventListener(RESTART_EVENT, restart);
    return () => window.removeEventListener(RESTART_EVENT, restart);
  }, []);
  useEffect(() => {
    if (!complete) heading.current?.focus();
  }, [step, complete]);

  function finish(): void {
    localStorage.setItem(COMPLETION_KEY, "complete");
    setComplete(true);
  }

  async function enableLocation(): Promise<void> {
    setRequesting(true);
    setPermissionError("");
    try {
      const allowed = locationResult === true || await requestForegroundLocationPermission();
      setLocationResult(allowed);
      if (allowed) {
        setInitialLocation(await acquireForegroundLocation());
        finish();
      }
    }
    catch (cause) {
      console.error("Could not enable location during onboarding", { error: errorDiagnostic(cause) });
      setPermissionError(cause instanceof Error ? cause.message : t("Could not request location access. Please try again."));
    } finally { setRequesting(false); }
  }

  async function openPermissionSettings(): Promise<void> {
    setPermissionError("");
    try { await openLocationSettings(); }
    catch (cause) {
      console.error("Could not open onboarding permission settings", { error: errorDiagnostic(cause) });
      setPermissionError(cause instanceof Error ? cause.message : t("Could not open device Settings."));
    }
  }

  useEffect(() => {
    if (complete || requesting) return;
    if (pages[step].kind !== "location") return;
    let active = true;
    const refresh = async (): Promise<void> => {
      setCheckingPermission(true);
      try {
        const allowed = await readForegroundLocationPermission();
        if (active) setLocationResult(allowed);
      } catch (cause) {
        if (active) setPermissionError(cause instanceof Error ? cause.message : t("Could not check permission status."));
        console.error("Could not refresh onboarding permissions", { error: errorDiagnostic(cause) });
      } finally { if (active) setCheckingPermission(false); }
    };
    void refresh();
    const onVisible = (): void => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    let listener: { remove: () => Promise<void> } | undefined;
    if (nativeApp) {
      void CapacitorApp.addListener("appStateChange", ({ isActive }) => { if (isActive) void refresh(); })
        .then(handle => { if (active) listener = handle; else void handle.remove(); })
        .catch(cause => {
          console.error("Could not observe onboarding permission changes", { error: errorDiagnostic(cause) });
          if (active) setPermissionError(cause instanceof Error ? cause.message : t("Could not check permission status."));
        });
    }
    return () => { active = false; document.removeEventListener("visibilitychange", onVisible); if (listener) void listener.remove(); };
  }, [nativeApp, complete, step, requesting]);

  if (complete) return <OnboardingLocationContext.Provider value={initialLocation}>{children}</OnboardingLocationContext.Provider>;
  const page = pages[step];
  const needsSettings = nativeApp && locationResult === false;
  const busy = requesting || checkingPermission;
  return (
    <main className="onboarding" data-testid="onboarding">
      <div className="onboarding-layout">
        <header className="onboarding-header">
          <span className="onboarding-brand"><HecateMark size={28} /> Hecate</span>
          <div className="guide-heading">
            {page.kind === "discover" && <GuideMotionButton controls={motionControls} />}
            {page.kind === "discover" && <button type="button" data-testid="onboarding-skip" onClick={finish}>{t("Skip intro")}</button>}
          </div>
        </header>
        <IntroArtwork key={page.kind} kind={page.kind} />
        <section key={page.title} className="onboarding-copy" aria-labelledby="onboarding-title">
          <h1 id="onboarding-title" tabIndex={-1} ref={heading}>{t(page.title)}</h1>
          <p className="onboarding-description">{t(page.description)}</p>
          {(page.kind === "discover" || locationResult !== false) && <p className="onboarding-caption">{t(page.caption)}</p>}
          {page.kind === "location" && locationResult === false && <p className="onboarding-warning" role="status"><PermissionWarningIcon />{t("You can enable this later in Settings.")}</p>}
          {permissionError && <p className="onboarding-permission-error onboarding-warning" role="alert"><PermissionWarningIcon />{permissionError}</p>}
        </section>
        <footer className="onboarding-footer">
          <div className="onboarding-progress" aria-hidden="true">{pages.map((item, index) => <span key={item.title} className={index === step ? "is-current" : ""} />)}</div>
          <div className="onboarding-actions">
            {step > 0 && <button type="button" className="onboarding-back" data-map-back data-testid="onboarding-back" disabled={busy} onClick={() => { setPermissionError(""); setStep(step - 1); }}>{t("Back")}</button>}
            {page.kind === "discover" ? (
              <button type="button" className="onboarding-next" data-testid="onboarding-next" onClick={() => setStep(1)}>{t("Continue")}</button>
            ) : needsSettings ? (
              <button type="button" className="onboarding-next" data-testid="onboarding-settings" disabled={busy} onClick={() => void openPermissionSettings()}>{t("Open Settings")}</button>
            ) : (
              <button type="button" className="onboarding-next" data-testid="onboarding-permission" disabled={busy}
                onClick={locationResult === false ? finish : () => void enableLocation()}>
                {checkingPermission ? t("Checking permission…") : requesting ? t("Finding your location") : locationResult === false ? t("Explore with Hecate") : locationResult ? t("Find my location") : t("Enable location")}
              </button>
            )}
          </div>
          {page.kind === "location" && (needsSettings || locationResult !== false) && <button type="button" className="onboarding-later" data-testid="onboarding-later" disabled={busy} onClick={finish}>{t("Not now")}</button>}
        </footer>
      </div>
    </main>
  );
}

function PermissionWarningIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10.3 4-8 14a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4m0 4h.01" /></svg>;
}
