import { Capacitor, registerPlugin } from "@capacitor/core";
import { useCallback, useEffect, useState } from "react";
import { errorDiagnostic } from "./diagnostics";
import { t } from "./i18n";

export type HealthTotals = { steps?: number; kcal?: number };
type Interval = { startedAt: number; finishedAt: number };
interface JourneyHealthPlugin {
  connect(): Promise<void>;
  dailySteps(): Promise<Pick<HealthTotals, "steps">>;
  totals(interval: Interval): Promise<HealthTotals>;
}

const health = registerPlugin<JourneyHealthPlugin>("JourneyHealth");
const supported = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("JourneyHealth");

export function validateHealthTotals(result: HealthTotals): HealthTotals {
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("Invalid journey health response.");
  const { steps, kcal } = result;
  if (steps !== undefined && (!Number.isSafeInteger(steps) || steps < 0)) throw new RangeError("Invalid journey step count.");
  if (kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0)) throw new RangeError("Invalid journey active energy.");
  return { steps, kcal };
}

export function clearHealthPreference(userId: string): void {
  localStorage.removeItem(`hecate:journey-health:${userId}`);
}

export type HealthPreference = {
  source: string;
  enabled: boolean;
  pending: boolean;
  error: string;
  toggle: () => Promise<void>;
};

/** Store only the opt-in, scoped to this device and signed-in account. */
export function useHealthPreference(userId: string | null): HealthPreference | null {
  const key = supported && userId ? `hecate:journey-health:${userId}` : null;
  const [enabledKey, setEnabledKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setEnabledKey(key && localStorage.getItem(key) === "enabled" ? key : null);
    setError("");
  }, [key]);
  if (!key) return null;
  const enabled = enabledKey === key;
  const source = Capacitor.getPlatform() === "ios" ? "Apple Health" : "Health Connect";
  const toggle = async (): Promise<void> => {
    setPending(true);
    setError("");
    try {
      if (enabled) localStorage.removeItem(key);
      else {
        await health.connect();
        localStorage.setItem(key, "enabled");
      }
      setEnabledKey(enabled ? null : key);
    } catch (failure) {
      console.error("Could not change journey health access", errorDiagnostic(failure));
      setError(t("Check access to steps and active calories in {{source}}.", { source }));
    } finally {
      setPending(false);
    }
  };
  return { enabled, pending, error, source, toggle };
}

const readDailySteps = () => health.dailySteps();

export function useDailySteps(visible: boolean) {
  return useHealthTotals(readDailySteps, null, visible);
}

export function useJourneyHealth(startedAt: number, finishedAt: number | null, visible: boolean) {
  const readJourney = useCallback(async (): Promise<HealthTotals> => {
    const end = finishedAt ?? Date.now();
    if (end <= startedAt) return {};
    return health.totals({ startedAt, finishedAt: end });
  }, [startedAt, finishedAt]);
  return useHealthTotals(readJourney, finishedAt, visible);
}

/** Read fresh aggregates only while visible. Health stores can post samples after a journey ends. */
function useHealthTotals(query: () => Promise<HealthTotals>, finishedAt: number | null, visible: boolean) {
  const [values, setValues] = useState<HealthTotals>({});
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!visible) {
      setLoaded(false);
      setValues({});
      return;
    }
    let disposed = false;
    let timer: number;
    const read = async (): Promise<void> => {
      try {
        const totals = validateHealthTotals(await query());
        if (disposed) return;
        setValues(totals);
        setFailed(false);
      } catch (failure) {
        if (disposed) return;
        console.error("Could not read health totals", errorDiagnostic(failure));
        setValues({});
        setFailed(true);
      }
      setLoaded(true);
      if (!finishedAt || Date.now() - finishedAt < 120_000) timer = window.setTimeout(read, 15_000);
    };
    void read();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [query, finishedAt, visible]);
  return { ...values, failed, loaded };
}
