import { formatDistance } from "../distanceFormat";
import { t, useAppTranslation } from "../i18n";
import type { JourneyHistoryEntry } from "../journeyHistory";

export function JourneyInvitation({ last }: { last: JourneyHistoryEntry | null }) {
  useAppTranslation();
  return <div className="journey-invitation" role="status">
    <strong>{last ? t("Ready for another discovery?") : t("Make your first discovery")}</strong>
    <p>{last ? t("Last journey · {{distance}} travelled", { distance: formatDistance(last.travelledKm) })
      : t("Start a journey and walk to reveal the map.")}</p>
  </div>;
}
