import { mdiHeartPulse } from "@mdi/js";
import { currentLanguage, formatNumber, t, useAppTranslation } from "../i18n";
import { type HealthPreference, useDailySteps, useJourneyHealth } from "../journeyHealth";

function HealthIcon({ path }: { path: string }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={path} /></svg>;
}

export function HealthSetting({ preference }: { preference: HealthPreference }) {
  useAppTranslation();
  const { source, enabled, pending, toggle, error } = preference;
  return <>
    <button className="account-settings-link" type="button" role="switch" aria-checked={enabled}
      data-testid="health-setting" disabled={pending} onClick={() => void toggle()}>
      <span className="account-settings-link__mark"><HealthIcon path={mdiHeartPulse} /></span>
      <span><strong>{source}</strong><small>{t("Show steps and active calories on this device only.")}</small></span>
      <strong>{enabled ? t("On") : t("Off")}</strong>
    </button>
    {error && <p role="alert">{error}</p>}
  </>;
}

type Props = { startedAt: number; finishedAt: number | null; visible: boolean; source: string };

export function JourneyHealth({ startedAt, finishedAt, visible, source }: Props) {
  useAppTranslation();
  const { steps, kcal, failed, loaded } = useJourneyHealth(startedAt, finishedAt, visible);
  if (!visible) return null;
  if (loaded && (failed || (finishedAt !== null && steps === undefined && kcal === undefined))) {
    return <p className="health-status" role="status">{failed
      ? t("Check access to steps and active calories in {{source}}.", { source })
      : t("No data from {{source}} yet. Check permissions or try again after syncing.", { source })}</p>;
  }
  return <div className="journey-health" data-testid="journey-health">
    {finishedAt === null && <h3>{t("This journey")}</h3>}
    <dl className="exploration-recap__details" aria-label={source} aria-busy={!loaded}>
      <div><dt>{t("Steps")}</dt><dd>{steps?.toLocaleString(currentLanguage()) ?? "—"}</dd></div>
      <div><dt>{t("Active calories")}</dt><dd>{kcal === undefined ? "—" : formatNumber(kcal, kcal < 1 ? 1 : 0) + " kcal"}</dd></div>
    </dl>
  </div>;
}

export function DailySteps({ visible }: { visible: boolean }) {
  useAppTranslation();
  const { steps, loaded } = useDailySteps(visible);
  if (!visible) return null;
  return <div data-testid="daily-steps" aria-busy={!loaded}>
    <dt>{t("Steps today")}</dt>
    <dd>{steps?.toLocaleString(currentLanguage()) ?? "—"}</dd>
  </div>;
}
