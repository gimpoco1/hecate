import { t, useAppTranslation } from "../i18n";
import { RouteNotice } from "./RouteNotice";
import { ChevronIcon, RouteIcon, TrashIcon, XIcon } from "./Icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { searchDestinations, type DestinationResult } from "../destinationSearch";
import type { RoutePoint } from "../explorationRouting";
import { cityPointPredicate, type CityBoundary } from "../city";

export type CityLookup = "loading" | "unsupported" | "failed";

type Props = {
  cityLookup: CityLookup;
  onRetryCity: () => void;
  recent: readonly DestinationResult[] | null; historyError: string; onClearHistory: () => void; onRemoveRecent: (result: DestinationResult) => void; near: RoutePoint | null; city: CityBoundary | null; onSelect: (result: DestinationResult) => void };

export function DestinationSearch({ cityLookup, onRetryCity, recent, historyError, onClearHistory, onRemoveRecent, near, city, onSelect }: Props) {
  useAppTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DestinationResult[]>([]);
  const [pending, setPending] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsCityIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nearRef = useRef(near);
  nearRef.current = near;

  const search = useCallback(async (): Promise<void> => {
    if (!city || query.trim().length < 3) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setPending(true); setError(""); setSearched(false);
    try {
      const found = await searchDestinations(query, nearRef.current, city, controller.signal);
      if (controller.signal.aborted) return;
      resultsCityIdRef.current = city.id;
      setResults(found); setSearched(true);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : t("Destination search failed. Try again."));
    } finally { if (!controller.signal.aborted) setPending(false); }
  }, [query, city]);

  useEffect(() => {
    controllerRef.current?.abort();
    setPending(false); setSearched(false); setError("");
    if (!city || query.trim().length < 3 || city.id !== resultsCityIdRef.current) setResults([]);
    if (city && query.trim().length >= 3) {
      timerRef.current = setTimeout(() => { void search(); }, 400);
    }
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      controllerRef.current?.abort();
    };
  }, [search, city, query]);

  const selectDestination = (result: DestinationResult): void => {
    controllerRef.current?.abort();
    inputRef.current?.blur();
    onSelect(result);
  };

  const contains = city ? cityPointPredicate(city) : null;
  const visibleRecent = contains ? (recent ?? []).filter(({ point }) => contains(point)).slice(0, 3) : [];

  return <div className="destination-search">
    {(city || cityLookup === "loading") && <form onSubmit={(event) => { event.preventDefault(); void search(); }}>
      <div className="destination-search-field">
        <input ref={inputRef} data-testid="destination-input" type="search" enterKeyHint="search" aria-label={t("Search for a destination")} placeholder={city ? t("Search in {{value0}}", { value0: city.name }) : t("Finding your city…")}
          aria-busy={!city} value={query} autoComplete="off"
          onChange={(event) => { controllerRef.current?.abort(); setPending(false); setResults([]); setQuery(event.target.value); setSearched(false); setError(""); }} />
        {query && <button className="destination-search-clear" type="button" aria-label={t("Clear destination search")} onPointerDown={(event) => event.preventDefault()} onClick={() => {
          controllerRef.current?.abort();
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          setQuery(""); setResults([]); setPending(false); setSearched(false); setError("");
          inputRef.current?.focus();
        }}><XIcon size={18} /></button>}
      </div>
    </form>}
    {pending && <p className="exploration-route-progress" role="status"><span />{t("Searching…")}</p>}
    {city && !query && <p className="exploration-route-help">{t("Or tap the map to choose a destination.")}</p>}
    {!city && cityLookup === "failed" && <RouteNotice title={t("Search unavailable")}
      message={t("Tap the map to choose a destination.")}
      action={<button type="button" className="route-notice-action" data-testid="retry-city" onClick={onRetryCity}>{t("Retry")}</button>} />}
    {!city && cityLookup !== "failed" && <p className="exploration-route-help" role="status">
      {cityLookup === "unsupported" ? t("No city search here. Tap the map to choose a destination.") : t("Tap the map to choose a destination.")}
    </p>}
    {historyError && <RouteNotice title={t("Recent destinations unavailable")} message={historyError} action={<button className="route-notice-action" type="button" onClick={onClearHistory}>{t("Clear history")}</button>} />}
    {error && <RouteNotice title={t("Search unavailable")} message={error} action={<button className="route-notice-action" type="button" aria-label={t("Retry destination search")} onClick={() => void search()}>{t("Retry")}</button>} />}
    {searched && results.length === 0 && city && <p className="exploration-route-caption" role="status">{t("No places found in {{value0}}. Check the address or try another name.", { value0: city.name })}</p>}
    {!query.trim() && visibleRecent.length > 0 && <section className="destination-recent" aria-label={t("Recent destinations")}>
      <div className="destination-recent-heading"><strong>{t("Recent destinations")}</strong><button type="button" aria-label={t("Clear destination history")} onClick={onClearHistory}>{t("Clear history")}</button></div>
      <div className="destination-search-results">{visibleRecent.map((result) => <div className="destination-recent-row" key={`${result.point.lng}:${result.point.lat}`}>
        <div className="destination-recent-track">
          <button type="button" aria-label={t("Choose recent destination: {{value0}}, {{value1}}", { value0: result.name, value1: result.detail })} title={t("{{value0}} · {{value1}}", { value0: result.name, value1: result.detail })} onClick={() => selectDestination(result)}><RouteIcon size={16} /><strong>{result.name}</strong><ChevronIcon size={14} /></button>
          <button className="destination-recent-remove" type="button" aria-label={t("Remove recent destination: {{value0}}", { value0: result.name })} onClick={() => onRemoveRecent(result)}><TrashIcon size={18} /></button>
        </div>
      </div>)}</div>
    </section>}
    <div className="destination-search-results" aria-label={t("Destination suggestions")} aria-busy={pending}>
      {results.map((result) => <button type="button" key={result.id} data-testid="destination-result" aria-label={t("Choose destination: {{value0}}", { value0: result.name })} onClick={() => selectDestination(result)}><strong>{result.name}</strong><small>{result.detail}</small></button>)}
    </div>
  </div>;
}
