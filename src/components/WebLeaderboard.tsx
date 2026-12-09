import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { errorDiagnostic } from "../diagnostics";
import { observeAuthSession } from "../authSession";
import { formatNumber, t, useAppTranslation, setLanguagePreference } from "../i18n";
import { LeaderboardLanguageButton, LanguageSettings } from "./LanguageSettings";
import { AuthEntry } from "./AuthEntry";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { User } from "@supabase/supabase-js";
import { personalAchievementDefinition } from "../achievements";
import { authRedirectUrl } from "../auth";
import { setAppearancePreference } from "../appearance";
import {
  leaderboardCityHash,
  leaderboardCitySlug,
  leaderboardCitySlugFromHash,
} from "../routes";
import { earnedCityMilestones } from "../badges";
import type { LeaderboardDestination } from "../leaderboardBrowser";
import { AchievementArtwork } from "./AchievementArtwork";
import { AchievementCard } from "./AchievementCard";
import { CityLevelStars } from "./CityLevelStars";
import { TopographyBackground } from "./TopographyBackground";
import {
  displayNameForUser,
  loadLeaderboardCities,
  loadCityExplorers,
  loadLeaderboardEntry,
  type LeaderboardCitySummary,
  loadMyLeaderboardProfile,
  publishLeaderboardSnapshot,
  unpublishLeaderboardSnapshot,
  type LeaderboardEntry,
  type LeaderboardProfile,
} from "../leaderboard";
import { needsCityDistanceRefresh, refreshLeaderboardCityDistances } from "../leaderboardCityDistances";
import {
  isAutomaticUpdatesEnabled,
  setAutomaticUpdatesEnabled,
} from "../automaticUpdates";
import { hasWalksSyncedSince, isSyncConfigured, loadDiscoveredCityOptions, supabase, type DiscoveredCityOption } from "../storage";
import { ChevronIcon, HecateMark, UserIcon, XIcon } from "./Icons";

const APP_STORE_URL = "https://apps.apple.com/app/hecate-explore/id6811544963";
const APP_DEEP_LINK = "hecate://open";
const APP_STORE_BADGE_URL =
  "https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/en-us?size=250x83";

function formatDistance(value: number) {
  if (value < 1) return `${Math.round(value * 1_000)} m`;
  return `${formatNumber(value, value >= 10 ? 1 : 2)} km`;
}

function formatPercentage(value: number) {
  if (value > 0 && value < 0.1) return "<0.1%";
  if (value < 10) return `${formatNumber(value, 1)}%`;
  return `${Math.round(value)}%`;
}

function relativeUpdate(value: string) {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return t("Just updated");
  if (minutes < 60) return t("{{value0}}m ago", { value0: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("{{value0}}h ago", { value0: hours });
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : t("{{value0}}d ago", { value0: days });
}

function ExplorerAvatar({ name, rank }: { name: string; rank?: number }) {
  useAppTranslation();
  return (
    <span
      className={`leaderboard-avatar leaderboard-avatar--${rank ?? "row"}`}
      aria-hidden="true"
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

function ExplorerProfilePanel({
  entry,
  onClose,
}: {
  entry: LeaderboardEntry | null;
  onClose: () => void;
}) {
  useAppTranslation();
  if (!entry) return null;
  const cityMilestones = entry.cities.flatMap((city) =>
    earnedCityMilestones(city.cityId, city.cityName, city.discoveredKm),
  );
  const personalAchievements = entry.achievements.map(
    personalAchievementDefinition,
  );

  return (
    <div className="explorer-profile-backdrop" onClick={onClose}>
      <aside
        className="explorer-profile"
        data-testid="leaderboard-explorer-profile"
        role="dialog"
        aria-modal="true"
        aria-labelledby="explorer-profile-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="leaderboard-panel__close"
          data-swipe-back
          type="button"
          onClick={onClose}
          aria-label={t("Close explorer profile")}
        >
          <XIcon />
        </button>
        <div className="explorer-profile__identity">
          <ExplorerAvatar name={entry.displayName} />
          <div>
            <div className="eyebrow">{t("Explorer passport")}</div>
            <h2 id="explorer-profile-title">{entry.displayName}</h2>
          </div>
        </div>
        <div className="explorer-profile__summary">
          <span>
            <strong>{formatDistance(entry.totalDiscoveredKm)}</strong>
            <small>{t("shared ground")}</small>
          </span>
          <span>
            <strong>{entry.cities.length}</strong>
            <small>{t("shared cities")}</small>
          </span>
          <span>
            <strong>{personalAchievements.length}</strong>
            <small>{t("achievements earned")}</small>
          </span>
        </div>
        {personalAchievements.length > 0 && (
          <section
            className="explorer-achievements"
            aria-labelledby="achievements-title"
          >
            <div>
              <div className="eyebrow">{t("Earned achievements")}</div>
              <h3 id="achievements-title">{t("Stories from the map.")}</h3>
            </div>
            <ul>
              {personalAchievements.map((achievement) => (
                <li key={achievement.id}>
                  <AchievementCard achievement={achievement} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="explorer-passport" aria-labelledby="passport-title">
          <div>
            <div className="eyebrow">{t("City stars")}</div>
            <h3 id="passport-title">{t("Places made personal.")}</h3>
          </div>
          {cityMilestones.length ? (
            <ul>
              {cityMilestones.map((milestone) => (
                <li
                  key={`${milestone.cityId}:${milestone.id}`}
                  className={`passport-badge passport-badge--${milestone.level}`}
                >
                  <span className="passport-badge__seal" aria-hidden="true">
                    <AchievementArtwork
                      image={milestone.image}
                      title={milestone.title}
                      size={38}
                    />
                  </span>
                  <span>
                    <strong>{milestone.title}</strong>
                    <small>{milestone.cityName}</small>
                    <small className="passport-badge__meaning">{t("{{value0}} km of new ground", { value0: milestone.thresholdKm })}</small>
                  </span>
                  <CityLevelStars level={milestone.level} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="explorer-passport__empty">{t("The first star unlocks after 5 km of new ground in a shared city.")}</div>
          )}
        </section>
        <p className="explorer-profile__privacy">{t("Earned achievements and the city totals this explorer chose to share are shown. Routes and locations remain private.")}</p>
      </aside>
    </div>
  );
}

type AccountPanelProps = {
  open: boolean;
  user: User | null;
  entryId: string | null;
  publishedDisplayName: string | null;
  displayNameChanges: number;
  profileLoaded: boolean;
  profileLoadFailed: boolean;
  onProfileRetry: () => void;
  authPending: boolean;
  publishedEntry: LeaderboardEntry | null;
  onClose: () => void;
  onPublished: () => Promise<void>;
  onPublishSuccess: (message: string) => void;
};

function LeaderboardAccountPanel({
  open,
  user,
  entryId,
  publishedDisplayName,
  displayNameChanges,
  profileLoaded,
  profileLoadFailed,
  onProfileRetry,
  authPending,
  publishedEntry,
  onClose,
  onPublished,
  onPublishSuccess,
}: AccountPanelProps) {
  useAppTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [cityList, setCityList] = useState<{ userId: string; options: DiscoveredCityOption[] } | null>(null);
  const [cityStatus, setCityStatus] = useState<"loading" | "ready" | "error">("loading");
  const [cityAttempt, setCityAttempt] = useState(0);
  const [distanceStatus, setDistanceStatus] = useState<"loading" | "ready" | "error">("loading");
  const [distanceAttempt, setDistanceAttempt] = useState(0);
  const [walkCheck, setWalkCheck] = useState<{ publishedAt: string; status: "new" | "unchanged" | "error" } | null>(null);
  const [walkCheckAttempt, setWalkCheckAttempt] = useState(0);
  const [editedCityIds, setEditedCityIds] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [autoUpdatesEnabled, setAutoUpdatesEnabled] = useState(
    isAutomaticUpdatesEnabled,
  );
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const displayNameDirty = useRef(false);
  const accountSettingsRef = useRef<HTMLDetailsElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const userId = user?.id ?? null;
  const cityOptions = cityList?.userId === userId ? cityList.options : null;
  const publishedAt = publishedEntry?.updatedAt;

  useEffect(() => {
    if (!open) {
      setCityList(null);
      setWalkCheck(null);
      setCityStatus("loading");
      setDistanceStatus("loading");
      displayNameDirty.current = false;
      setEditedCityIds(null);
      return;
    }
    if (!user) {
      setDisplayName("");
      displayNameDirty.current = false;
      return;
    }
    if (!displayNameDirty.current) {
      setDisplayName(displayNameForUser(user, publishedDisplayName));
    }
  }, [open, publishedDisplayName, user]);

  useEffect(() => {
    if (!open || !userId) return;
    const controller = new AbortController();
    void loadDiscoveredCityOptions(userId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setCityList({ userId, options: result });
      setCityStatus("ready");
      setDistanceStatus(result.some(needsCityDistanceRefresh) ? "loading" : "ready");
    }).catch(error => {
      if (controller.signal.aborted) return;
      console.error("Could not load cities for leaderboard sharing", { error: errorDiagnostic(error) });
      setCityStatus("error");
    });
    return () => controller.abort();
  }, [open, cityAttempt, userId]);

  useEffect(() => {
    if (!open || !userId || !cityOptions?.some(needsCityDistanceRefresh)) return;
    const controller = new AbortController();
    void refreshLeaderboardCityDistances(userId, cityOptions, controller.signal).then(options => {
      if (controller.signal.aborted) return;
      setCityList({ userId, options });
      setDistanceStatus("ready");
    }).catch(error => {
      if (controller.signal.aborted) return;
      console.error("Could not load private city distances", { error: errorDiagnostic(error) });
      setDistanceStatus("error");
    });
    return () => controller.abort();
  }, [open, userId, cityOptions, distanceAttempt]);

  useEffect(() => {
    if (!open || !userId || !publishedAt) return;
    const controller = new AbortController();
    void hasWalksSyncedSince(userId, publishedAt, controller.signal).then(hasNewWalks => {
      if (!controller.signal.aborted) {
        setWalkCheck({ publishedAt, status: hasNewWalks ? "new" : "unchanged" });
      }
    }).catch(error => {
      if (controller.signal.aborted) return;
      console.error("Could not check for newly synced leaderboard journeys", { error: errorDiagnostic(error) });
      setWalkCheck({ publishedAt, status: "error" });
    });
    return () => controller.abort();
  }, [open, userId, publishedAt, walkCheckAttempt]);

  if (!open) return null;
  const publishedCities = new Map((publishedEntry?.cities ?? []).map(city => [city.cityId, city]));
  const cities = [...new Map([...publishedCities.values(), ...(cityOptions ?? [])].map(city => [city.cityId, city])).values()]
    .sort((a, b) => a.cityName.localeCompare(b.cityName));
  const selection = new Set(editedCityIds ?? (entryId ? [...publishedCities.keys()] : cities.map(city => city.cityId)));
  const selectedCityIds = cities.filter(city => selection.has(city.cityId)).map(city => city.cityId);
  const cityDistances = new Map((cityOptions ?? []).map(city => [city.cityId, city.discoveredKm]));
  const missingDistances = cities.some(city => cityDistances.get(city.cityId) == null && !publishedCities.has(city.cityId));
  const savedName = publishedDisplayName ?? publishedEntry?.displayName;
  const nameChanged = displayNameDirty.current && displayName.trim() !== savedName?.trim();
  const selectionChanged = editedCityIds !== null && (
    selectedCityIds.length !== publishedCities.size ||
    selectedCityIds.some(cityId => !publishedCities.has(cityId))
  );
  const distancesChanged = (cityOptions ?? []).some(city => {
    const published = publishedCities.get(city.cityId);
    return published && city.discoveredKm !== null && !needsCityDistanceRefresh(city) &&
      Math.round(city.discoveredKm * 1000) !== Math.round(published.discoveredKm * 1000);
  });
  const walkStatus = walkCheck?.publishedAt === publishedAt ? walkCheck?.status : undefined;
  const canPublish = !pending && cityStatus === "ready" && profileLoaded && selectedCityIds.length > 0 &&
    (!entryId || nameChanged || selectionChanged || distancesChanged || walkStatus === "new");

  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setPending(true);
    setMessage("");
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setError(Boolean(signInError));
    setMessage(signInError?.message ?? "");
    setPending(false);
  };

  const sendLink = async () => {
    if (!supabase || !email.trim()) {
      setError(true);
      setMessage(t("Enter your email address first."));
      return;
    }
    setPending(true);
    const { error: linkError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: authRedirectUrl(),
        shouldCreateUser: false,
      },
    });
    setError(Boolean(linkError));
    setMessage(
      linkError?.message ?? t("Check your inbox for your Hecate sign-in link."),
    );
    setPending(false);
  };

  const publish = async () => {
    if (!user || displayName.trim().length < 2) {
      if (accountSettingsRef.current) accountSettingsRef.current.open = true;
      nameInputRef.current?.focus();
      setError(true);
      setMessage(t("Choose a public name with at least 2 characters."));
      return;
    }
    if (!selectedCityIds.length) {
      setError(true);
      setMessage(t("Choose at least one city to share."));
      return;
    }
    if (selectedCityIds.length > 500) {
      setError(true);
      setMessage(t("Choose up to 500 cities to share."));
      return;
    }
    setPending(true);
    setMessage("");
    try {
      // The publishing function validates the selection and calculates the current public scores.
      await publishLeaderboardSnapshot(displayName, selectedCityIds, user.id);
      await onPublished();
      displayNameDirty.current = false;
      setEditedCityIds(null);
      setError(false);
      onPublishSuccess(
        entryId
          ? t("Your public ranking is up to date.")
          : t("You are now on the leaderboard."),
      );
    } catch (caught) {
      const detail =
        caught && typeof caught === "object" && "message" in caught
          ? String(caught.message)
          : "";
      if (detail.includes("already taken")) {
        if (accountSettingsRef.current) accountSettingsRef.current.open = true;
        nameInputRef.current?.focus();
      }
      setError(true);
      setMessage(
        detail.includes("already taken")
          ? t("That public name is already taken. Choose another one.")
          : detail.includes("only be changed once")
            ? t("Your public name has already been changed once and is now locked.")
            : detail === t("Choose at least one city to share.")
              ? detail
              : t("Your ranking could not be published. Try again in a moment."),
      );
    } finally {
      setPending(false);
    }
  };

  const unpublish = async () => {
    setPending(true);
    setUnpublishing(true);
    setMessage("");
    try {
      await unpublishLeaderboardSnapshot();
      await onPublished();
      setError(false);
      setMessage(
        t("Your public snapshot has been removed. Your private discoveries are unchanged."),
      );
    } catch {
      setError(true);
      setMessage(t("Unable to remove your public snapshot right now."));
    } finally {
      setUnpublishing(false);
      setPending(false);
    }
  };

  const publicNameField = (
    <label
      className="leaderboard-name-field"
      htmlFor="leaderboard-name"
    >
      {t("Public name")} <input
        id="leaderboard-name"
        ref={nameInputRef}
        value={displayName}
        onChange={(event) => {
          displayNameDirty.current = true;
          setDisplayName(event.target.value.slice(0, 30));
        }}
        minLength={2}
        maxLength={30}
        disabled={!profileLoaded || displayNameChanges >= 1}
      />
      <small className="leaderboard-name-help">
        {!profileLoaded
          ? t("Loading your public profile…")
          : displayNameChanges >= 1
            ? t("Your public name is locked. Contact support to request a change.")
            : publishedDisplayName
              ? t("You can change your public name one more time.")
              : t("Choose carefully. You can change this name once later.")}
      </small>
    </label>
  );
  const statusMessage = message && (
    <div
      className={`leaderboard-message ${error ? "leaderboard-message--error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {message}
    </div>
  );

  return (
    <div className="leaderboard-panel-backdrop" onClick={onClose}>
      <aside
        className="leaderboard-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-panel-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="leaderboard-panel__header">
          <h2 id="leaderboard-panel-title">{t("Leaderboard sharing")}</h2>
          <button
            className="leaderboard-panel__close"
            data-swipe-back
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <XIcon />
          </button>
        </header>
        <div className="leaderboard-panel__body" data-testid="leaderboard-panel-scroll">
          <div className="leaderboard-panel__intro">
            <p className="leaderboard-panel__privacy">{t("Selected city totals are public. Your routes and discovery map stay private.")}</p>
            <details className="leaderboard-panel__guide">
              <summary data-testid="leaderboard-sharing-guide">
                {t("How it works")} <ChevronIcon size={14} />
              </summary>
              <div>
                <p>{t("Your city rank is based on how far you’ve traveled while revealing new ground.")}</p>
                <p>{t("Choose your public name and select the cities you want to share.")}</p>
                <p>{t("Review what will be public, then choose “{{publish}}”.", { publish: entryId ? t("Update my ranking") : t("Publish my ranking") })}</p>
                <p>{t("All earned achievements appear automatically.")}</p>
              </div>
            </details>
          </div>
          {!isSyncConfigured ? (
            <div className="leaderboard-message leaderboard-message--error">{t("Account sync is not configured for this build.")}</div>
          ) : authPending ? (
            <p className="leaderboard-message" role="status">{t("Loading your public profile…")}</p>
          ) : !user ? (
            <div className="auth-panel">
              <AuthEntry disabled={pending} onPendingChange={setPending}>
                <form className="leaderboard-signin" onSubmit={signIn}>
                  <fieldset className="auth-form-fields" disabled={pending}>
                    <label htmlFor="leaderboard-email">{t("Email")}</label>
                    <input
                      id="leaderboard-email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      required
                      placeholder={t("you@example.com")}
                    />
                    <label htmlFor="leaderboard-password">{t("Password")}</label>
                    <input
                      id="leaderboard-password"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      required
                      placeholder={t("Your password")}
                    />
                    <button
                      className="leaderboard-primary-button"
                      type="submit"
                      disabled={pending}
                    >
                      {pending ? t("Signing in…") : t("Sign in")}
                    </button>
                    <button
                      className="leaderboard-link-button"
                      type="button"
                      onClick={() => void sendLink()}
                      disabled={pending}
                    >{t("Email me a sign-in link")}</button>
                  </fieldset>
                </form>
              </AuthEntry>
            </div>
          ) : (
            <>
              {profileLoadFailed && (
                <div className="leaderboard-city-sharing__status">
                  <p role="alert">{t("Your leaderboard profile could not be loaded. Try again.")}</p>
                  <button type="button" className="leaderboard-link-button" data-testid="leaderboard-profile-retry" onClick={onProfileRetry}>
                    {t("Try again")}
                  </button>
                </div>
              )}
              <fieldset className="leaderboard-city-sharing" data-testid="leaderboard-city-sharing">
                <legend>{t("Cities to share")}</legend>
                {cities.length > 0 && (
                  <div className="leaderboard-city-sharing__actions">
                    <span>{t("Cities selected")} <strong>{formatNumber(selectedCityIds.length, 0)}</strong></span>
                    <button
                      type="button"
                      disabled={!profileLoaded || pending}
                      onClick={() => setEditedCityIds(cities.map(city => city.cityId))}
                    >{t("Select all")}</button>
                  </div>
                )}
                {cityStatus === "loading" && <p className="leaderboard-city-sharing__status" role="status">{t("Loading your cities…")}</p>}
                {cityStatus === "error" && (
                  <div className="leaderboard-city-sharing__status">
                    <p role="alert">{t("Your private discovery data could not be loaded. Try again in a moment.")}</p>
                    <button type="button" className="leaderboard-link-button" data-testid="leaderboard-preview-retry" onClick={() => {
                      setCityStatus("loading");
                      setCityAttempt(attempt => attempt + 1);
                    }}>{t("Try again")}</button>
                  </div>
                )}
                {cityStatus === "ready" && cities.length === 0 && <p className="leaderboard-city-sharing__status" role="status">{t("Explore a city and sync your discoveries to share it here.")}</p>}
                {cities.length > 0 && <div className="leaderboard-city-sharing__list">
                  {cities.map((city) => {
                    const published = publishedCities.get(city.cityId);
                    const discoveredKm = cityDistances.get(city.cityId) ?? published?.discoveredKm;
                    return (
                      <label key={city.cityId}>
                        <input
                          type="checkbox"
                          checked={selection.has(city.cityId)}
                          disabled={!profileLoaded || pending}
                          data-testid={`leaderboard-share-city-${city.cityId}`}
                          onChange={(event) => {
                            setEditedCityIds(
                              event.target.checked
                                ? [...selectedCityIds, city.cityId]
                                : selectedCityIds.filter(cityId => cityId !== city.cityId),
                            );
                          }}
                        />
                        <span className="leaderboard-city-sharing__identity">{city.cityName}</span>
                        <strong data-testid={`leaderboard-city-distance-${city.cityId}`}>
                          {discoveredKm === undefined ? "—" : formatDistance(discoveredKm)}
                        </strong>
                      </label>
                    );
                  })}
                </div>}
                {cityStatus === "ready" && missingDistances && distanceStatus === "loading" && (
                  <p className="leaderboard-city-sharing__status" role="status">{t("Calculating your city distances…")}</p>
                )}
                {distanceStatus === "error" && (
                  <div className="leaderboard-city-sharing__status">
                    <p role="alert">{t("Could not update your city distances.")}</p>
                    <button type="button" className="leaderboard-link-button" data-testid="leaderboard-distance-retry" onClick={() => {
                      setDistanceStatus("loading");
                      setDistanceAttempt(attempt => attempt + 1);
                    }}>{t("Try again")}</button>
                  </div>
                )}
              </fieldset>
              {walkStatus === "error" && (
                <div className="leaderboard-city-sharing__status">
                  <p role="alert">{t("Could not check for new journeys to publish.")}</p>
                  <button type="button" className="leaderboard-link-button" onClick={() => {
                    setWalkCheck(null);
                    setWalkCheckAttempt(attempt => attempt + 1);
                  }}>{t("Try again")}</button>
                </div>
              )}
              {!entryId && publicNameField}
              <details className="leaderboard-account-settings" ref={accountSettingsRef}>
                <summary data-testid="leaderboard-account-settings">
                  {t("Account settings")} <ChevronIcon size={16} />
                </summary>
                <div className="leaderboard-account-settings__body">
                  <div className="leaderboard-account-line">
                    <ExplorerAvatar name={displayName || user.email || t("Explorer")} />
                    <span>
                      <strong>{user.email}</strong>
                      <small>{t("Private Hecate account")}</small>
                    </span>
                  </div>
                  {entryId && publicNameField}
                  <div className="leaderboard-settings-row">
                    <strong>{t("Automatic data updates")}</strong>
                    <button
                      type="button"
                      className={`leaderboard-toggle ${autoUpdatesEnabled ? "is-on" : ""}`}
                      role="switch"
                      aria-checked={autoUpdatesEnabled}
                      aria-label={t("Automatic data updates")}
                      onClick={() => {
                        const next = !autoUpdatesEnabled;
                        setAutoUpdatesEnabled(next);
                        setAutomaticUpdatesEnabled(next);
                      }}
                    >
                      {autoUpdatesEnabled ? t("On") : t("Off")}
                    </button>
                  </div>
                  {entryId && (
                    <button
                      className="leaderboard-unpublish"
                      type="button"
                      onClick={() => void unpublish()}
                      disabled={pending}
                    >
                      {unpublishing
                        ? t("Stopping sharing…")
                        : t("Stop sharing my ranking")}
                    </button>
                  )}
                </div>
              </details>
            </>
          )}
          {!user && statusMessage}
        </div>
        {isSyncConfigured && user && (
          <footer className="leaderboard-panel__footer" data-testid="leaderboard-panel-footer">
            {statusMessage}
            <button
              className="leaderboard-link-button leaderboard-panel__sign-out"
              type="button"
              data-testid="leaderboard-sign-out"
              onClick={() => void supabase?.auth.signOut({ scope: "local" })}
              disabled={pending}
            >{t("Sign out")}</button>
            <button
              className="leaderboard-primary-button"
              type="button"
              data-testid="leaderboard-publish"
              onClick={() => void publish()}
              disabled={!canPublish}
            >
              {pending && !unpublishing
                ? t("Updating…")
                : entryId
                  ? t("Update my ranking")
                  : t("Publish my ranking")}
            </button>
          </footer>
        )}
      </aside>
    </div>
  );
}

type NativeLeaderboardPresentation = {
  destination: LeaderboardDestination;
  onClose: () => void;
};

export function WebLeaderboard({ nativePresentation }: { nativePresentation?: NativeLeaderboardPresentation }) {
  useAppTranslation();
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [cityGroups, setCityGroups] = useState<LeaderboardCitySummary[]>([]);
  const [linkedCity, setLinkedCity] = useState<LeaderboardCitySummary | null>(null);
  const [hasMoreCities, setHasMoreCities] = useState(false);
  const [cityExplorers, setCityExplorers] = useState<LeaderboardCitySummary["explorers"]>([]);
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null);
  const [focusedEntry, setFocusedEntry] = useState<LeaderboardEntry | null>(null);
  const [pagePending, setPagePending] = useState(false);
  const refreshPending = useRef(false);
  const cityPageCount = useRef(1);
  const [focusedCitySlug, setFocusedCitySlug] = useState<string | null>(() => {
    if (!nativePresentation) return leaderboardCitySlugFromHash(window.location.hash);
    const destination = nativePresentation.destination;
    return destination.view === "board" && destination.cityName ? leaderboardCitySlug(destination.cityName) : null;
  });
  const [focusedEntryId, setFocusedEntryId] = useState<string | null>(null);
  const [showingMoreCities, setShowingMoreCities] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [panelOpen, setPanelOpen] = useState(() => nativePresentation
    ? nativePresentation.destination.view === "ranking"
    : new URLSearchParams(window.location.search).get("join") === "1");
  const [rankingToast, setRankingToast] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [myProfile, setMyProfile] = useState<LeaderboardProfile | null>(null);
  const [profileLoadedUserId, setProfileLoadedUserId] = useState<string | null>(
    null,
  );
  const [profileFailedUserId, setProfileFailedUserId] = useState<string | null>(null);
  const profileRequest = useRef(0);
  const boardRef = useRef<HTMLElement | null>(null);
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = user?.id ?? null;
  const closeNative = nativePresentation?.onClose;
  const nativeBackAction = useRef<() => void>(() => undefined);
  nativeBackAction.current = () => {
    if (languageSheetOpen) setLanguageSheetOpen(false);
    else if (focusedEntryId) setFocusedEntryId(null);
    else if (panelOpen) setPanelOpen(false);
    else closeNative?.();
  };

  useEffect(() => {
    if (!closeNative || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const listener = CapacitorApp.addListener("backButton", () => {
      if (active) nativeBackAction.current();
    });
    const reportError = (error: Error) => {
      console.error("Could not manage native leaderboard back navigation", { error: errorDiagnostic(error) });
    };
    void listener.catch(reportError);
    return () => {
      active = false;
      void listener.then(handle => handle.remove(), () => undefined).catch(reportError);
    };
  }, [closeNative]);

  const navigateToCity = (cityName: string | null): void => {
    setShowingMoreCities(false);
    const hash = leaderboardCityHash(cityName);
    if (!closeNative && window.location.hash !== hash) {
      window.history.pushState(
        null,
        "",
        `${window.location.pathname}${window.location.search}${hash}`,
      );
    }
    setFocusedCitySlug(leaderboardCitySlugFromHash(hash));
  };

  useEffect(() => {
    if (closeNative) return;
    const syncCityFromUrl = (): void => {
      setShowingMoreCities(false);
      setFocusedCitySlug(leaderboardCitySlugFromHash(window.location.hash));
    };
    window.addEventListener("popstate", syncCityFromUrl);
    window.addEventListener("hashchange", syncCityFromUrl);
    return () => {
      window.removeEventListener("popstate", syncCityFromUrl);
      window.removeEventListener("hashchange", syncCityFromUrl);
    };
  }, [closeNative]);

  const refresh = async () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    try {
      const pages: LeaderboardCitySummary[] = [];
      for (let page = 0; page < cityPageCount.current; page += 1) {
        const cities = await loadLeaderboardCities(page * 50, null);
        pages.push(...cities);
        if (cities.length < 50) break;
      }
      setCityGroups(pages);
      setHasMoreCities(pages.length === cityPageCount.current * 50);
      setLoadError("");
    } catch {
      setLoadError(t("The live leaderboard is temporarily unavailable."));
    } finally {
      refreshPending.current = false;
      setLoading(false);
    }
  };

  const loadAccountRanking = useCallback(async (expectedUserId: string): Promise<void> => {
    const request = ++profileRequest.current;
    setProfileFailedUserId(null);
    const isCurrent = () => profileRequest.current === request && userIdRef.current === expectedUserId;
    try {
      const profile = await loadMyLeaderboardProfile();
      if (!isCurrent()) return;
      const entry = profile?.entryId ? await loadLeaderboardEntry(profile.entryId) : null;
      if (!isCurrent()) return;
      if (profile?.entryId && !entry) throw new Error("The published leaderboard entry could not be loaded.");
      setMyProfile(profile);
      setMyEntry(entry);
      setProfileLoadedUserId(expectedUserId);
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Could not load the signed-in leaderboard profile", { error: errorDiagnostic(error) });
      setProfileLoadedUserId(null);
      setProfileFailedUserId(expectedUserId);
    }
  }, []);

  const refreshMine = async (): Promise<void> => {
    const expectedUserId = userIdRef.current;
    if (expectedUserId) await Promise.all([refresh(), loadAccountRanking(expectedUserId)]);
  };

  useEffect(() => {
    void refresh();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    if (!supabase) {
      return () =>
        document.removeEventListener("visibilitychange", refreshWhenVisible);
    }
    const client = supabase;
    let disposed = false;
    let fallbackInterval: number | null = null;
    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (disposed || refreshTimer !== null || document.visibilityState === "hidden") return;
      refreshTimer = window.setTimeout(() => { refreshTimer = null; void refresh(); }, 2000);
    };
    const stopFallbackPolling = () => {
      if (fallbackInterval === null) return;
      window.clearInterval(fallbackInterval);
      fallbackInterval = null;
    };
    const startFallbackPolling = () => {
      if (fallbackInterval !== null) return;
      void refresh();
      fallbackInterval = window.setInterval(() => void refresh(), 20_000);
    };
    const channel = client
      .channel("public-leaderboard")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leaderboard_entries" },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leaderboard_city_stats" },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (disposed) return;
        if (status === "SUBSCRIBED") {
          stopFallbackPolling();
        } else if (
          status === "TIMED_OUT" ||
          status === "CHANNEL_ERROR" ||
          status === "CLOSED"
        ) {
          startFallbackPolling();
        }
      });
    return () => {
      disposed = true;
      stopFallbackPolling();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void client.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!rankingToast) return;
    const timer = window.setTimeout(() => setRankingToast(""), 4_500);
    return () => window.clearTimeout(timer);
  }, [rankingToast]);

  useEffect(() => {
    if (!supabase) return;
    return observeAuthSession(supabase, (session, event) => {
      if (!closeNative && event === "SIGNED_OUT") {
        setAppearancePreference("system");
        void setLanguagePreference("system").catch((error: Error) => {
          console.error("Could not reset language after sign-out", { error });
          setLoadError(t("Could not save your language. Check that device storage is available and try again."));
        });
      }
      setUser(session?.user ?? null);
      setAuthReady(true);
    }, (error) => {
      console.error("Could not read account session", { error: errorDiagnostic(error) });
      setLoadError(error.message);
    });
  }, [closeNative]);

  const sessionUserId = user?.id;
  useEffect(() => {
    setMyProfile(null);
    setMyEntry(null);
    setProfileLoadedUserId(null);
    setProfileFailedUserId(null);
    if (sessionUserId) void loadAccountRanking(sessionUserId);
    return () => { profileRequest.current += 1; };
  }, [loadAccountRanking, sessionUserId]);

  const remainingCities = cityGroups.slice(9);
  const focusedCity =
    cityGroups.find(
      (group) => leaderboardCitySlug(group.cityName) === focusedCitySlug,
    ) ?? linkedCity;
  useEffect(() => {
    setLinkedCity(null);
    if (!focusedCitySlug || cityGroups.some(group => leaderboardCitySlug(group.cityName) === focusedCitySlug)) return;
    let active = true;
    void loadLeaderboardCities(0, focusedCitySlug).then(groups => { if (active) setLinkedCity(groups[0] ?? null); })
      .catch(() => { if (active) setLoadError(t("This city could not be loaded. Try again.")); });
    return () => { active = false; };
  }, [focusedCitySlug, cityGroups]);
  useEffect(() => {
    if (!focusedCity && !showingMoreCities) return;
    boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusedCity?.cityId, showingMoreCities]);
  const profileLoaded = !user || profileLoadedUserId === user.id;
  const currentProfile = profileLoaded ? myProfile : null;
  const myEntryId = currentProfile?.entryId ?? null;

  useEffect(() => {
    setFocusedEntry(null);
    if (!focusedEntryId) return;
    let active = true;
    void loadLeaderboardEntry(focusedEntryId).then(entry => { if (active) setFocusedEntry(entry); })
      .catch(() => { if (active) setLoadError(t("This explorer’s profile could not be loaded. Try again.")); });
    return () => { active = false; };
  }, [focusedEntryId]);

  useEffect(() => {
    setCityExplorers([]);
    if (!focusedCity) return;
    let active = true;
    void loadCityExplorers(focusedCity, 0).then(explorers => { if (active) setCityExplorers(explorers); })
      .catch(() => { if (active) setLoadError(t("This city’s ranking could not be loaded. Try again.")); });
    return () => { active = false; };
  }, [focusedCity]);

  const moreCities = async (): Promise<void> => {
    setPagePending(true);
    try {
      const page = await loadLeaderboardCities(cityPageCount.current * 50, null);
      cityPageCount.current += 1;
      setCityGroups(current => [...current, ...page]);
      setHasMoreCities(page.length === 50);
    } catch { setLoadError(t("More cities could not be loaded. Try again.")); }
    finally { setPagePending(false); }
  };

  const moreExplorers = async (): Promise<void> => {
    if (!focusedCity) return;
    setPagePending(true);
    try {
      const page = await loadCityExplorers(focusedCity, cityExplorers.length);
      setCityExplorers(current => [...current, ...page]);
    } catch { setLoadError(t("More explorers could not be loaded. Try again.")); }
    finally { setPagePending(false); }
  };

  return (
    <main className="leaderboard-page" data-testid="leaderboard-page">
      {rankingToast && (
        <div
          className="account-toast account-toast--success"
          role="status"
          aria-live="polite"
        >
          <span className="account-toast__mark" aria-hidden="true">
            ✓
          </span>
          <span className="account-toast__message">{rankingToast}</span>
        </div>
      )}
      <TopographyBackground />
      <header className="leaderboard-header">
        {closeNative ? (
          <button type="button" className="leaderboard-brand leaderboard-brand--back" data-testid="native-leaderboard-back"
            aria-label={t("Back")} data-swipe-back onClick={closeNative}>
            <span className="leaderboard-brand__mark"><ChevronIcon size={20} /></span>
            <span className="leaderboard-brand__title">{t("Leaderboard")}</span>
          </button>
        ) : (
          <a className="leaderboard-brand" href="/" aria-label={t("Hecate leaderboard home")}>
            <span className="leaderboard-brand__mark"><HecateMark size={26} /></span>
            <span className="leaderboard-brand__title">
              {t("Hecate")}
              <span className="leaderboard-brand__section">{t("Leaderboard")}</span>
            </span>
          </a>
        )}
        {languageSheetOpen && <LanguageSettings onBack={() => setLanguageSheetOpen(false)} onClose={() => setLanguageSheetOpen(false)} />}
        <nav aria-label={t("Leaderboard navigation")}>
          <LeaderboardLanguageButton onClick={() => setLanguageSheetOpen(true)} />
          <button type="button" className="leaderboard-account-button" data-testid="leaderboard-account-open" onClick={() => setPanelOpen(true)}>
            <UserIcon size={17} />
            {myEntryId || (closeNative && user) ? t("My ranking") : t("Join the board")}
          </button>
        </nav>
      </header>

      <section className="leaderboard-hero">
        <div className="leaderboard-live">
          <span />  {t("Live leaderboard")} </div>
        <h1>{t("leaderboard.heroQuestion")}</h1>
        <p>{t("Every walk reveals a little more. See who has uncovered the most new ground and how your favorite cities compare.")}</p>
        {!closeNative && (
          <div
            className="leaderboard-app-actions"
            aria-label={t("Get or open Hecate")}
          >
            <a
              className="leaderboard-app-store-badge"
              href={APP_STORE_URL}
              target="_blank"
              rel="noreferrer"
              aria-label={t("Download Hecate on the App Store")}
            >
              <img
                src={APP_STORE_BADGE_URL}
                alt={t("Download on the App Store")}
                width="133"
                height="44"
              />
            </a>
            <a
              className="leaderboard-open-app-badge"
              href={APP_DEEP_LINK}
              aria-label={t("Open Hecate app")}
            >
              <span aria-hidden="true">
                <HecateMark size={22} />
              </span>
              <span>
                <small>{t("OPEN IN")}</small>
                <strong>{t("Hecate")}</strong>
              </span>
            </a>
          </div>
        )}
      </section>

      <section
        ref={boardRef}
        className="leaderboard-board"
        aria-labelledby="ranking-title"
      >
        <div className="leaderboard-board__header">
          {focusedCity || showingMoreCities ? (
            <div className="city-detail-heading">
              <button type="button" onClick={() => navigateToCity(null)}>
                <ChevronIcon size={17} />  {t("All cities")} </button>
              <div className="eyebrow">{t("City leaderboard")}</div>
              <h2 id="ranking-title">
                {focusedCity ? focusedCity.cityName : t("More cities")}
              </h2>
            </div>
          ) : (
            <div>
              <div className="eyebrow">{t("City leaderboards")}</div>
              <h2 id="ranking-title">{t("Discovery, place by place.")}</h2>
            </div>
          )}
          {focusedCity ? (
            <div className="city-detail-total">
              <strong>{formatDistance(focusedCity.totalDiscoveredKm)}</strong>
              <span>{t("explorersTogether", { count: focusedCity.explorerCount })}</span>
            </div>
          ) : (
            <p></p>
          )}
        </div>

        {loadError && (
          <div
            className="leaderboard-empty leaderboard-empty--error"
            role="alert"
          >
            {loadError}
            <button type="button" onClick={() => void refresh()}>{t("Try again")}</button>
          </div>
        )}
        {!loadError && loading && (
          <div className="leaderboard-loading" role="status">
            <span />
            <span />
            <span />
          </div>
        )}
        {!loadError && !loading && !cityGroups.length && (
          <div className="leaderboard-empty">
            <HecateMark size={38} />
            <h3>{t("The first place is waiting.")}</h3>
            <p>{t("Publish a discovery snapshot to add the first city. Nothing is shared until you choose to.")}</p>
            <button type="button" onClick={() => setPanelOpen(true)}>{t("Join the leaderboard")}</button>
          </div>
        )}

        {!focusedCity && !showingMoreCities && cityGroups.length > 0 && (
          <div className="city-treemap" aria-label={t("City rankings")}>
            {cityGroups.slice(0, 9).map((group, index) => {
              const size = Math.sqrt(
                group.totalDiscoveredKm / cityGroups[0].totalDiscoveredKm,
              );
              const compact =
                index >= 6 &&
                group.totalDiscoveredKm < cityGroups[0].totalDiscoveredKm * 0.1;
              const visibleExplorerCount = compact || index >= 2 ? 2 : 5;
              const myRank = group.explorers.findIndex(
                ({ entry }) => entry.entryId === myEntryId,
              );
              const myCity = myEntry?.cities.some(
                (city) => city.cityId === group.cityId,
              );
              const cityCard = (
                <article
                  key={group.cityId}
                  className={`city-treemap__tile${compact ? " city-treemap__tile--compact" : ""}${myCity ? " city-treemap__tile--personal" : ""}`}
                  style={
                    {
                      "--city-size": `${50 * size}%`,
                      "--city-grow": 1 + size,
                      "--city-height": `${compact ? 126 + 35 * size : 180 + 100 * size}px`,
                      "--city-title-size": `${16 + 11 * size}px`,
                    } as CSSProperties
                  }
                >
                  <button
                    className="city-treemap__open-card"
                    data-testid={`leaderboard-city-${group.cityId}`}
                    type="button"
                    aria-label={t("View the {{value0}} ranking", { value0: group.cityName })}
                    onClick={() => navigateToCity(group.cityName)}
                  />
                  <span className="city-treemap__top">
                    <span className="city-treemap__number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {myCity && (
                      <span className="city-treemap__personal">
                        {myRank >= 0 ? t("Your rank #{{value0}}", { value0: myRank + 1 }) : t("Your city")}
                      </span>
                    )}
                  </span>
                  <span className="city-treemap__content">
                    <span className="city-treemap__headline">
                      <span className="city-treemap__name">
                        {group.cityName}
                      </span>
                      <span className="city-treemap__distance">
                        {formatDistance(group.totalDiscoveredKm)}
                        <small>{t("total")}</small>
                      </span>
                    </span>
                  </span>
                  <ol
                    className="city-treemap__leaders"
                    aria-label={t("Top explorers in {{value0}}", { value0: group.cityName })}
                  >
                    {group.explorers
                      .slice(0, visibleExplorerCount)
                      .map(({ entry, city }, explorerIndex) => (
                        <li key={entry.entryId}>
                          <button
                            className="city-treemap__leader-button"
                            type="button"
                            onClick={() => setFocusedEntryId(entry.entryId)}
                            aria-label={t("View {{value0}}'s explorer passport", { value0: entry.displayName })}
                          >
                            <span className="city-treemap__leader-rank">
                              {explorerIndex + 1}
                            </span>
                            <span
                              className="city-treemap__leader-avatar"
                              aria-hidden="true"
                            >
                              {entry.displayName.trim().charAt(0).toUpperCase()}
                            </span>
                            <span className="city-treemap__leader-name">
                              {entry.displayName}
                            </span>
                            {group.explorers.length > 1 && (
                              <strong>
                                {formatDistance(city.discoveredKm)}
                              </strong>
                            )}
                          </button>
                        </li>
                      ))}
                  </ol>
                  <span className="city-treemap__action" aria-hidden="true">
                    {t("View city ranking")} <ChevronIcon size={14} />
                  </span>
                </article>
              );
              return (remainingCities.length > 0 || hasMoreCities) && index === 8 ? (
                <div
                  key={group.cityId}
                  className="city-treemap__last"
                  style={
                    {
                      "--city-size": `${50 * size}%`,
                      "--city-grow": 1 + size,
                    } as CSSProperties
                  }
                >
                  {cityCard}
                  <button
                    type="button"
                    className="city-treemap__more"
                    onClick={() => setShowingMoreCities(true)}
                  >
                    <strong>{t("More cities")}</strong>
                    <span>
                      {remainingCities.length}{hasMoreCities ? "+" : ""}  {t("more")} <ChevronIcon size={16} />
                    </span>
                  </button>
                </div>
              ) : (
                cityCard
              );
            })}
          </div>
        )}

        {showingMoreCities && (
          <ol
            className="city-directory"
            start={10}
            aria-label={t("More city rankings")}
          >
            {remainingCities.map((group, index) => (
              <li key={group.cityId}>
                <a href={leaderboardCityHash(group.cityName)} onClick={closeNative ? event => {
                  event.preventDefault();
                  navigateToCity(group.cityName);
                } : undefined}>
                  <span className="city-detail-list__rank">{index + 10}</span>
                  <strong>{group.cityName}</strong>
                  <span>
                    {formatDistance(group.totalDiscoveredKm)}{" "}
                    <small>{t("total")}</small>
                  </span>
                  <ChevronIcon size={16} />
                </a>
              </li>
            ))}
          </ol>
        )}

        {showingMoreCities && hasMoreCities && (
          <button type="button" data-testid="leaderboard-more-cities" disabled={pagePending} onClick={() => void moreCities()}>{t("Load more cities")}</button>
        )}

        {focusedCity && (
          <ol
            className="city-detail-list"
            data-testid="leaderboard-city-explorers"
            aria-label={t("Top explorers in {{value0}}", { value0: focusedCity.cityName })}
          >
            {cityExplorers.map(({ entry, city }, index) => (
              <li
                key={entry.entryId}
                className={
                  entry.entryId === myEntryId ? "city-detail-list__mine" : ""
                }
              >
                <button
                  type="button"
                  data-testid={`leaderboard-explorer-${entry.entryId}`}
                  onClick={() => setFocusedEntryId(entry.entryId)}
                  aria-label={t("View {{value0}}'s explorer passport", { value0: entry.displayName })}
                >
                  <span className="city-detail-list__rank">{index + 1}</span>
                  <ExplorerAvatar name={entry.displayName} />
                  <span className="city-detail-list__identity">
                    <strong>{entry.displayName}</strong>
                    <small>{relativeUpdate(entry.updatedAt)}</small>
                  </span>
                  <span className="city-detail-list__metric">
                    <strong>{formatDistance(city.discoveredKm)}</strong>
                    <small>{t("{{value0}} of{{value1}} {{value2}}", { value0: formatPercentage(city.discoveredPercentage), value1: " ", value2: focusedCity.cityName })}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {focusedCity && cityExplorers.length > 0 && cityExplorers.length < focusedCity.explorerCount && (
          <button type="button" data-testid="leaderboard-more-explorers" disabled={pagePending} onClick={() => void moreExplorers()}>{t("Load more explorers")}</button>
        )}
      </section>

      <section className="leaderboard-privacy">
        <span className="leaderboard-privacy__icon">✓</span>
        <div>
          <strong>{t("Private until you say otherwise.")}</strong>
          <p>{t("Your position and paths never appear here. The board shows only the public name and totals you choose to publish, and you can remove them at any time.")}</p>
        </div>
        <button type="button" onClick={() => setPanelOpen(true)}>
          {t("Manage my snapshot")} <ChevronIcon size={17} />
        </button>
      </section>

      {!closeNative && (
        <footer className="leaderboard-footer">
          <span>{t("Hecate · Discover your world")}</span>
          <nav>
            <a href="/privacy-policy.html">{t("Privacy")}</a>
            <a href="/support.html">{t("Support")}</a>
          </nav>
        </footer>
      )}
      <LeaderboardAccountPanel
        key={user?.id ?? "signed-out"}
        open={panelOpen}
        user={user}
        entryId={myEntryId}
        publishedDisplayName={currentProfile?.displayName ?? null}
        displayNameChanges={currentProfile?.displayNameChanges ?? 0}
        profileLoaded={profileLoaded}
        profileLoadFailed={!!sessionUserId && profileFailedUserId === sessionUserId}
        onProfileRetry={() => { if (sessionUserId) void loadAccountRanking(sessionUserId); }}
        authPending={!!closeNative && !authReady}
        publishedEntry={myEntry?.entryId === myEntryId ? myEntry : null}
        onClose={() => setPanelOpen(false)}
        onPublished={refreshMine}
        onPublishSuccess={(message) => {
          setPanelOpen(false);
          setRankingToast(message);
        }}
      />
      <ExplorerProfilePanel
        entry={focusedEntry}
        onClose={() => setFocusedEntryId(null)}
      />
    </main>
  );
}
