import { useEffect, type RefObject } from "react";
import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import { cityBounds, type CityBoundary } from "../city";
import { formatDistance } from "../distanceFormat";
import { t, useAppTranslation } from "../i18n";

/** Fit the projected globe to the shorter screen edge at the overview latitude. */
export function globeZoom(): number {
  const diameter = Math.min(window.innerWidth * 0.9, window.innerHeight * 0.65);
  return Math.log2(diameter * Math.PI * Math.cos(24 * Math.PI / 180) / 512);
}

type Props = {
  mapRef: RefObject<MapLibreMap | null>;
  cities: CityBoundary[];
  distance: number;
  journeys: number;
  onSelect: (city: CityBoundary) => void;
};

export function DiscoveryGlobe({ mapRef, cities, distance, journeys, onSelect }: Props) {
  useAppTranslation();
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = cities.map(city => {
      const { west, east, north, south } = cityBounds(city);
      const element = document.createElement("button");
      element.type = "button";
      element.className = "globe-city";
      element.dataset.testid = "globe-city";
      element.title = city.name;
      element.setAttribute("aria-label", city.name);
      element.onclick = event => {
        event.stopPropagation();
        onSelect(city);
      };
      return new Marker({ element, opacityWhenCovered: 0 })
        .setLngLat([(west + east) / 2, (south + north) / 2])
        .addTo(map);
    });
    return () => { for (const marker of markers) marker.remove(); };
  }, [cities, mapRef, onSelect]);

  return <dl className="globe-summary" data-testid="globe-summary">
    <div><dt>{t("cityLabel", { count: cities.length })}</dt><dd>{cities.length}</dd></div>
    <div><dt>{t("New ground")}</dt><dd>{formatDistance(distance)}</dd></div>
    <div><dt>{t("walkLabel", { count: journeys })}</dt><dd>{journeys}</dd></div>
  </dl>;
}
