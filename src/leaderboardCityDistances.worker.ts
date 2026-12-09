import { discoveredCityDistanceKm, type CityBoundary } from "./city";
import type { Coordinate } from "./types";

export type CityDistance = { cityId: string; discoveredKm: number };
export type CityDistanceRequest = { points: Coordinate[]; cities: { cityId: string; boundary: CityBoundary }[] };

self.addEventListener("message", (event: MessageEvent<CityDistanceRequest>) => {
  const { points, cities } = event.data;
  self.postMessage(cities.map(({ cityId, boundary }): CityDistance => ({
    cityId,
    discoveredKm: discoveredCityDistanceKm(points, boundary),
  })));
});
