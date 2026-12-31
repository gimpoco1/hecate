import { useEffect, useRef, useState } from "react";
import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import { mdiReplay, mdiShareVariantOutline, mdiDownload } from "@mdi/js";
import { Capacitor } from "@capacitor/core";
import { errorDiagnostic } from "../diagnostics";
import { splitRoute } from "../geo";
import type { MapReward } from "../goalRewards";
import { t, useAppTranslation } from "../i18n";
import type { JourneyRecapRoute } from "../journeyRecap";
import { createJourneyShareImage } from "../journeyShareImage";
import { saveMapImage } from "../mapImageExport";
import { prepareRouteGeometry, routePositionAtDistance } from "../routeGeometry";
import type { Coordinate, DiscoveryCell } from "../types";
import { DiscoveryMap, revealJourney } from "./DiscoveryMap";
import { MapHighlightLegend } from "./MapHighlightLegend";

type Props = {
  firstStreet: Coordinate | null;
  reward: MapReward;
  route: JourneyRecapRoute;
  points: Coordinate[];
  cells: DiscoveryCell[];
  newGroundKm: number;
  travelledKm: number;
  duration: string;
};

const ignoreZoom = (): void => undefined;

export function JourneyRecapMap({ firstStreet, reward, route, points, cells, newGroundKm, travelledKm, duration }: Props) {
  useAppTranslation();
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const native = Capacitor.isNativePlatform();

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !firstStreet) return;
    const element = document.createElement("span");
    element.className = "first-street-marker";
    element.textContent = "✦";
    element.title = t("Your first discovery");
    const marker = new Marker({ element, anchor: "bottom", offset: [0, -9] }).setLngLat(firstStreet).addTo(map);
    return () => { marker.remove(); };
  }, [firstStreet, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !playing) return;
    const tracks = splitRoute(route.points)
      .filter(segment => segment.some(point => point.lat !== segment[0].lat || point.lng !== segment[0].lng))
      .map(prepareRouteGeometry);
    const total = tracks.reduce((km, track) => km + track.distanceKm, 0);
    const element = document.createElement("div");
    element.className = "recap-marker";
    const marker = new Marker({ element }).setLngLat(route.points[0]).addTo(map);
    const start = performance.now();
    let frame: number;
    let index = 0;
    let previousKm = 0;
    const tick = (now: number): void => {
      const fraction = Math.min(1, (now - start) / 2800);
      const distance = total * fraction;
      while (index < tracks.length - 1 && previousKm + tracks[index].distanceKm < distance) {
        previousKm += tracks[index++].distanceKm;
      }
      marker.setLngLat(routePositionAtDistance(tracks[index], distance - previousKm));
      if (fraction < 1) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); marker.remove(); };
  }, [playing, route]);

  async function share(): Promise<void> {
    setSaving(true);
    setError("");
    try {
      const image = await createJourneyShareImage(route, newGroundKm, travelledKm, duration);
      await saveMapImage(image, "journey");
    } catch (failure) {
      console.error("Could not export journey card", { error: errorDiagnostic(failure) });
      setError(failure instanceof Error ? failure.message : t("Could not create the journey image. Try again."));
    } finally { setSaving(false); }
  }

  return <>
    <div className="exploration-recap__map" data-short={travelledKm < 0.02}>
      <DiscoveryMap reward={reward} navigationFollowing={false} mode="discover" points={points} cells={cells}
        highlightedPoints={route.points} highlightedNewGroundSegments={route.newGroundSegments}
        onZoomChange={ignoreZoom} mapRef={mapRef} onReady={() => {
          if (mapRef.current && travelledKm > 0) revealJourney(mapRef.current);
          setReady(true);
        }}
        initialBounds={[[route.bounds.west, route.bounds.south], [route.bounds.east, route.bounds.north]]} />
      <div className="recap-tools">
        {travelledKm > 0 && <button type="button" aria-label={t("Replay journey")} aria-pressed={playing} data-testid="recap-replay"
          disabled={!ready} onClick={() => setPlaying(!playing)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={mdiReplay} /></svg>
        </button>}
        <button type="button" aria-label={native ? t("Share journey") : t("Save image")} data-testid="recap-export"
          aria-busy={saving} disabled={saving} onClick={() => void share()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={native ? mdiShareVariantOutline : mdiDownload} /></svg>
        </button>
      </div>
    </div>
    <MapHighlightLegend reward={reward} points={route.points} newGroundSegments={route.newGroundSegments} />
    {firstStreet && <button className="first-street-focus" type="button" data-testid="first-street-focus" disabled={!ready}
      onClick={() => mapRef.current?.easeTo({ center: firstStreet, zoom: 17, duration: 450 })}>
      <span aria-hidden="true">✦</span> {t("Your first discovery")}
    </button>}
    {error && <p role="alert">{error}</p>}
  </>;
}
