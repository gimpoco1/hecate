import { mdiCheck, mdiFire } from "@mdi/js";
import { useMemo } from "react";
import { currentLanguage, t, useAppTranslation } from "../i18n";
import { shiftJourneyDay, type JourneyHistoryEntry } from "../journeyHistory";
import { dailyJourneyActivity } from "../weeklyJourneyActivity";

export function JourneyStreak({ journeys, count, todayTravelledDistance }: {
  journeys: JourneyHistoryEntry[];
  count: number;
  todayTravelledDistance: number;
}) {
  useAppTranslation();
  const today = new Date().setHours(0, 0, 0, 0);
  const days = useMemo(() => dailyJourneyActivity(journeys, shiftJourneyDay(today, -6), 7), [journeys, today]);
  const weekday = new Intl.DateTimeFormat(currentLanguage(), { weekday: "short" });
  return <div className="journey-streak" data-testid="drawer-streak">
    <strong>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={mdiFire} /></svg>
      {t("Current streak")}
    </strong>
    <strong>{t("day", { count })}</strong>
    <div className="journey-streak__days">
      {days.map(day => {
        const active = day.startedAt === today ? todayTravelledDistance > 0 : day.travelledKm > 0;
        return <span key={day.startedAt} aria-current={day.startedAt === today ? "date" : undefined}
          data-active={active}>
          <span aria-hidden="true">{active &&
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d={mdiCheck} /></svg>}
          </span>
          {day.startedAt === today ? t("Today") : weekday.format(day.startedAt)}
        </span>;
      })}
    </div>
  </div>;
}
