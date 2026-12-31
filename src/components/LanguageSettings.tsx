import { SheetDialog, SheetHeader } from "./SheetDialog";
import { useState } from "react";
import { LANGUAGES, LANGUAGE_NAMES, currentLanguage, languagePreference, setLanguagePreference, t, useAppTranslation, type LanguagePreference } from "../i18n";
import { mdiTranslate } from "@mdi/js";
import { ChevronIcon } from "./Icons";
import { errorHaptic, selectionHaptic } from "../haptics";

type Props = { onBack: () => void; onClose: () => void };

export function LanguageSettings({ onBack, onClose }: Props) {
  useAppTranslation();
  const [error, setError] = useState("");
  const preference = languagePreference();
  async function chooseLanguage(value: LanguagePreference): Promise<void> {
    try {
      await setLanguagePreference(value);
      setError("");
      selectionHaptic();
    } catch (error) {
      errorHaptic();
      console.error("Could not save language", { preference: value, error });
      setError(t("Could not save your language. Check that device storage is available and try again."));
    }
  }
  return (<SheetDialog className="sheet-backdrop gpx-import-backdrop" labelledBy="language-settings-title" onDismiss={onBack}>
    <section className="sheet profile-collection-sheet appearance-settings-sheet" data-testid="language-panel"
      onClick={event => event.stopPropagation()}>
      <SheetHeader id="language-settings-title" testId="language" title={t("Language")} eyebrow={t("Preferences")}
        backLabel={t("Back")} closeLabel={t("Close")} onBack={onBack} onClose={onClose} />
      <fieldset className="language-options" aria-label={t("App language")}>
        {(["system", ...LANGUAGES] as const).map(value => <label key={value}>
          <input type="radio" name="language" value={value} checked={preference === value} data-testid={`language-${value}`}
            onChange={() => void chooseLanguage(value)} />
          <span lang={value === "system" ? undefined : value}>{value === "system" ? t("System · follows your device") : LANGUAGE_NAMES[value]}</span>
        </label>)}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </section>
  </SheetDialog>);
}

export function LanguageButton({ onClick }: { onClick: () => void }) {
  useAppTranslation();
  const preference = languagePreference();
  return <button type="button" className="account-settings-link" data-testid="language-open" aria-label={t("Open language settings")} aria-haspopup="dialog" onClick={onClick}>
    <span className="account-settings-link__mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={mdiTranslate} /></svg></span><span><strong>{t("Language")}</strong><small>{preference === "system" ? t("System · follows your device") : LANGUAGE_NAMES[preference]}</small></span><ChevronIcon size={16} strokeWidth={2.3} />
  </button>;
}

export function LeaderboardLanguageButton({ onClick }: { onClick: () => void }) {
  useAppTranslation();
  const language = currentLanguage();
  const name = LANGUAGE_NAMES[language];
  return <button type="button" className="leaderboard-language-button" data-testid="language-open"
    aria-label={`${t("Open language settings")}: ${name}`} aria-haspopup="dialog" onClick={onClick}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={mdiTranslate} /></svg>
    <span className="leaderboard-language-button__name" lang={language}>{name}</span>
    <span className="leaderboard-language-button__code" aria-hidden="true">{language.toUpperCase()}</span>
    <ChevronIcon size={13} />
  </button>;
}
