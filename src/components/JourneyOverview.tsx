import { selectionHaptic } from "../haptics";
import { JourneyChart } from "./JourneyChart";
import { formatDistance } from "../distanceFormat";
import type { ReactNode } from "react";
import { mdiCalendarOutline } from "@mdi/js";
import { formatElapsedDuration } from "../durationFormat";
import { journeyPeriod, type JourneyHistoryFilters, journeyDateValue, parseJourneyDate, shiftJourneyDay } from "../journeyHistory";
import { ChevronIcon, XIcon } from "./Icons";
import { currentLanguage, formatNumber, t, useAppTranslation } from "../i18n";
import type { DiscoveryJourneyMetric } from "../geo";
import { dailyJourneyActivity, type JourneyActivityTotals, journeyActivityTotals, weeklyJourneyActivity } from "../weeklyJourneyActivity";

type Props = {
  filters: JourneyHistoryFilters;
  onFiltersChange: (filters: JourneyHistoryFilters) => void;
  interval: ReturnType<typeof journeyPeriod>;
  earliest: number;
  journeys: DiscoveryJourneyMetric[];
  visibleJourneys: DiscoveryJourneyMetric[];
};

export function JourneyOverview({ filters, onFiltersChange, interval, earliest, journeys, visibleJourneys }: Props) {
  useAppTranslation();
  const { period, anchor, selectedDay } = filters;
  const { start, end, days, previous } = interval;
  const monthly = period === "month";
  const now = Date.now();
  const dates = new Intl.DateTimeFormat(currentLanguage(), { month: "short", day: "numeric" });
  const last = shiftJourneyDay(end, -1);
  const range = monthly ? new Date(start).toLocaleDateString(currentLanguage(), { month: "long", year: "numeric" })
    : new Intl.DateTimeFormat(currentLanguage(), { month: "short", day: "numeric", year: "numeric" }).formatRange(start, last);
  const activity = monthly ? dailyJourneyActivity(journeys, start, days) : weeklyJourneyActivity(journeys, start).days;
  const activeDays = activity.filter(day => day.travelledKm > 0).length;
  const summary = journeyActivityTotals(visibleJourneys);
  const summaryLabel = selectedDay === null ? range : dates.format(selectedDay);
  const changePeriod = (value: JourneyHistoryFilters["period"]): void => {
    if (value === period) return;
    selectionHaptic();
    onFiltersChange({ ...filters, period: value });
  };
  const selectDay = (day: number | null): void => onFiltersChange({ period, anchor: day ?? anchor, selectedDay: day });
  const navigate = (date: number): void => {
    selectionHaptic();
    onFiltersChange({ period, anchor: date, selectedDay: null });
  };
  return <section className="journey-week" data-testid="history-overview" aria-label={t("Journey history")}>
    <div className="segmented-control" role="group" aria-label={t("Journey history")}>
      {(["week", "month"] as const).map(value => <button key={value} type="button" data-testid={`history-${value}`}
        aria-pressed={period === value} onClick={() => changePeriod(value)}>
        {value === "week" ? t("Week") : t("Month")}
      </button>)}
    </div>
    <div className="journey-week__navigation weekly-journey-activity__navigation">
      <button type="button" className="icon-button journey-week__previous" data-testid="history-previous"
        aria-label={monthly ? t("Previous month") : t("Previous week")} disabled={start <= earliest}
        onClick={() => navigate(Math.max(previous, earliest))}><ChevronIcon size={18} /></button>
      <div>
        <label className="journey-week__date-picker" title={t("Jump to date")}>
          <strong aria-live="polite">{range}</strong>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={mdiCalendarOutline} /></svg>
          <input type="date" data-testid="journey-jump-date" aria-label={t("Jump to date")}
            min={journeyDateValue(earliest)} max={journeyDateValue(now)}
            value={journeyDateValue(anchor)} onChange={event => {
              const input = event.currentTarget;
              if (!input.value) navigate(now);
              else if (input.reportValidity()) selectDay(parseJourneyDate(input.value));
            }} />
        </label>
      </div>
      <button type="button" className="icon-button" data-testid="history-next"
        aria-label={monthly ? t("Next month") : t("Next week")} disabled={end > now}
        onClick={() => navigate(end)}><ChevronIcon size={18} /></button>
    </div>
    {journeys.length === 0 ? <div className="journey-week__empty" role="status">
      <span className="journey-week__empty-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d={mdiCalendarOutline} /></svg></span>
      <strong>{monthly ? t("No journeys this month.") : t("No journeys this week.")}</strong>
    </div> : <JourneyChart key={period + start} days={activity} selectedDay={selectedDay}
      onDaySelect={day => selectDay(day === selectedDay ? null : day)} />}
    {(journeys.length > 0 || selectedDay !== null) && <div className="journey-week__selection">
      <span role="status">{t("journeyCount", { count: summary.journeyCount })}</span>
      {selectedDay === null ? <span>{t("Active days")} {activeDays}/{days}</span> :
        <button type="button" className="journey-history-tools__clear" data-testid="journey-clear-filter"
          aria-label={summaryLabel + " · " + t("Clear filter")} onClick={() => selectDay(null)}>
          {summaryLabel} <XIcon size={15} />
        </button>}
    </div>}
    {journeys.length > 0 && renderJourneyTotals(summary, summaryLabel)}
  </section>;
}

function renderJourneyTotals(summary: JourneyActivityTotals, summaryLabel: string): ReactNode {
  return <dl className="journey-week__totals" aria-label={summaryLabel} data-testid="journey-week-totals">
    <div><dt>{t("Distance")}</dt><dd>{formatDistance(summary.travelledKm)}</dd></div>
    <div><dt>{t("New ground short")}</dt><dd>{formatDistance(summary.newGroundKm)}
      {summary.discoveryRatio !== null && <small aria-label={t("Discovery ratio")} data-testid="weekly-discovery-ratio"> {formatNumber(summary.discoveryRatio * 100, 0)}%</small>}
    </dd></div>
    <div><dt>{t("Active time")}</dt><dd>{formatElapsedDuration(summary.durationMs)}</dd></div>
  </dl>;
}
