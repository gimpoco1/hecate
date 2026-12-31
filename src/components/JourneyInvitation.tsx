import { t, useAppTranslation } from "../i18n";

export function JourneyInvitation() {
  useAppTranslation();
  return <div className="journey-invitation" role="status">
    <strong>{t("Make your first discovery")}</strong>
    <p>{t("Start a journey and walk to reveal the map.")}</p>
  </div>;
}
