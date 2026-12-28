import { useMemo, useState } from "react";
import type { JourneyHistoryEntry } from "../journeyHistory";
import { currentLanguage, t, useAppTranslation } from "../i18n";
import { journeyActivityTotals } from "../weeklyJourneyActivity";
import { ChevronIcon } from "./Icons";
import { renderJourneyTotals } from "./JourneyWeekOverview";

type Props = { journeys: JourneyHistoryEntry[] };

function activeMonths(journeys: JourneyHistoryEntry[]): number[] {
  return [...new Set([Date.now(), ...journeys.map(journey => journey.finishedAt)].map(timestamp => {
    const date = new Date(timestamp);
    return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  }))].sort((a, b) => b - a);
}

export function MonthlyDiscovery({ journeys }: Props) {
  useAppTranslation();
  const months = useMemo(() => activeMonths(journeys), [journeys]);
  const [selected, setSelected] = useState<number | null>(null);
  const start = selected !== null && months.includes(selected) ? selected : months[0];
  const index = months.indexOf(start);
  const date = new Date(start);
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
  const month = journeys.filter(journey => journey.finishedAt >= start && journey.finishedAt < end);
  const totals = journeyActivityTotals(month);
  const daily = Array.from({ length: days }, () => 0);
  for (const journey of month) daily[new Date(journey.finishedAt).getDate() - 1] += journey.newGroundKm;
  const peak = Math.max(...daily);
  const label = date.toLocaleDateString(currentLanguage(), { month: "long", year: "numeric" });

  return <section className="journey-week monthly-discovery" data-testid="monthly-discovery" aria-label={t("Monthly discovery")}>
    <div className="journey-week__navigation">
      <button type="button" className="icon-button journey-week__previous" data-testid="month-previous"
        aria-label={t("Previous active month")} disabled={index === months.length - 1}
        onClick={() => setSelected(months[index + 1])}><ChevronIcon size={18} /></button>
      <div aria-live="polite">
        <strong>{label}</strong>
        <span>{t("journeyCount", { count: totals.journeyCount })}</span>
      </div>
      <button type="button" className="icon-button" data-testid="month-next"
        aria-label={t("Next active month")} disabled={index === 0}
        onClick={() => setSelected(months[index - 1])}><ChevronIcon size={18} /></button>
    </div>
    {peak > 0 && <>
      <div className="monthly-discovery__label">{t("New ground by day")}</div>
      <div className="monthly-discovery__days" key={start} aria-hidden="true">
        {daily.map((km, day) => <span key={day} style={{ height: km > 0 ? Math.max(8, km / peak * 100) + "%" : "3px", opacity: km ? 1 : 0.18 }} />)}
      </div>
    </>}
    {renderJourneyTotals(totals, label)}
  </section>;
}
