import { formatDistance } from "../distanceFormat";
import { currentLanguage, t, useAppTranslation } from "../i18n";
import { shiftJourneyDay } from "../journeyHistory";
import type { WeeklyJourneyActivity } from "../weeklyJourneyActivity";

type Props = {
  days: WeeklyJourneyActivity["days"];
  selectedDay: number | null;
  onDaySelect: (date: number) => void;
};

export function JourneyChart({ days, selectedDay, onDaySelect }: Props) {
  useAppTranslation();
  const monthly = days.length > 7;
  const peak = Math.max(...days.map(day => day.travelledKm));
  const now = Date.now();
  const elapsedDays = days.filter(day => day.startedAt <= now).length;
  const selectedIndex = days.findIndex(day => day.startedAt === selectedDay);
  const weekday = new Intl.DateTimeFormat(currentLanguage(), { weekday: "short" });
  const calendar = new Intl.DateTimeFormat(currentLanguage(), { dateStyle: "full" });
  const describe = (index: number): string => {
    const day = days[index];
    const distance = t("{{date}}: {{distance}} travelled", {
      date: calendar.format(day.startedAt), distance: formatDistance(day.travelledKm),
    });
    return distance + ". " + t("New ground added: {{distance}}", { distance: formatDistance(day.newGroundKm) });
  };

  return <div className="journey-chart">
    <div className="journey-chart__scale">
      <span>{formatDistance(peak)}</span>
      <span className="weekly-journey-activity__legend"><i aria-hidden="true" />{t("New ground")}</span>
    </div>
    <div className="weekly-journey-activity__days" data-period={monthly ? "month" : "week"}>
      {days.map((day, index) => {
        const date = new Date(day.startedAt);
        const today = day.startedAt <= now && now < shiftJourneyDay(day.startedAt, 1);
        const content = <>
          <span className="weekly-journey-activity__bar-space" aria-hidden="true">
            <span className="weekly-journey-activity__bar" style={{ height: day.travelledKm ? Math.max(5, day.travelledKm / peak * 48) : 2 }}>
              <span className="weekly-journey-activity__new-ground" style={{ height: (day.travelledKm ? Math.min(1, day.newGroundKm / day.travelledKm) * 100 : 0) + "%" }} />
            </span>
          </span>
          {!monthly && <span aria-hidden="true">{weekday.format(date)}</span>}
          <small aria-hidden="true">{!monthly || index % 7 === 0 ? date.getDate() : ""}</small>
        </>;
        const attributes = {
          className: "weekly-journey-activity__day",
          "data-today": today,
          "data-future": day.startedAt > now,
          "data-selected": selectedIndex === index,
        };
        return monthly ? <span key={day.startedAt} {...attributes} aria-hidden="true">{content}</span>
          : <button type="button" key={day.startedAt} {...attributes} data-testid={`journey-day-${date.getDay()}`}
            aria-pressed={selectedIndex === index} aria-current={today ? "date" : undefined}
            disabled={day.startedAt > now} onClick={() => onDaySelect(day.startedAt)} aria-label={describe(index)}>
            {content}
          </button>;
      })}
      {monthly && <input type="range" className="journey-chart__range" data-testid="month-scrubber"
        aria-label={t("New ground by day")} aria-valuetext={selectedIndex < 0 ? t("Monthly discovery") : describe(selectedIndex)}
        min={0} max={elapsedDays} value={selectedIndex + 1}
        style={{ left: -50 / days.length + "%", width: elapsedDays / days.length * 100 + "%" }}
        onChange={event => {
          const index = event.currentTarget.valueAsNumber - 1;
          if (index >= 0) onDaySelect(days[index].startedAt);
          else if (selectedDay !== null) onDaySelect(selectedDay);
        }} />}
    </div>
  </div>;
}
