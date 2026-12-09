import { describe, expect, it } from "vitest";
import { discoveryCellsFromPoints } from "./geo";
import { leaderboardSnapshotForPublication } from "./leaderboardSnapshot";
import barcelonaGeometry from "./regions/barcelona-metropolitan.json";
import type { CityBoundary } from "./city";
import { cityLeaderboardGroups, cityTreemapLayout, displayNameForUser, leaderboardSnapshotForCities, leaderboardSnapshotFromDiscovery, mapLeaderboardRows, rankedEntries, refreshedPublishedSnapshot } from "./leaderboard";
import type { Coordinate } from "./types";

const entries = mapLeaderboardRows([
  {
    entry_id: "a", display_name: "Mara", total_discovered_km: "12.5", city_count: 1, updated_at: "2026-09-20", calculation_version: 3,
    leaderboard_city_stats: [{ city_id: "barcelona", city_name: "Barcelona", discovered_km: "4.2", discovered_percentage: "1.8" }],
    achievement_ids: ["the-long-way", "not-real"],
  },
  {
    entry_id: "b", display_name: "Leo", total_discovered_km: 18, city_count: 1, updated_at: "2026-09-21", calculation_version: 3,
    leaderboard_city_stats: [
      { city_id: "barcelona", city_name: "Barcelona", discovered_km: 3, discovered_percentage: 2.4 },
      { city_id: "empty", city_name: "Empty City", discovered_km: 0, discovered_percentage: 0.02 },
    ],
  },
]);

describe("leaderboard ranking", () => {
  it("keeps a published public name instead of resetting it from the account after reload", () => {
    const user = {
      email: "orders.giacomo@gmail.com",
      user_metadata: {},
    } as Parameters<typeof displayNameForUser>[0];

    expect(displayNameForUser(user, "Night Walker")).toBe("Night Walker");
    expect(displayNameForUser(user, null)).toBe("orders.giacomo");
  });

  it("removes unselected cities from both the snapshot rows and shared total", () => {
    const shared = leaderboardSnapshotForCities({
      calculationVersion: 3,
      totalDiscoveredKm: 20,
      achievements: ["the-long-way"],
      cities: [
        { cityId: "barcelona", cityName: "Barcelona", discoveredKm: 12, discoveredPercentage: 2 },
        { cityId: "london", cityName: "Greater London", discoveredKm: 5, discoveredPercentage: 1 },
      ],
    }, ["london"]);

    expect(shared.cities.map(city => city.cityId)).toEqual(["london"]);
    expect(shared.totalDiscoveredKm).toBe(5);
    expect(shared.achievements).toEqual(["the-long-way"]);
  });

  it("refreshes only shared cities while publishing every earned achievement", () => {
    const refreshed = refreshedPublishedSnapshot({
      calculationVersion: 3,
      totalDiscoveredKm: 30,
      achievements: ["the-long-way", "city-hopper"],
      cities: [
        { cityId: "barcelona", cityName: "Barcelona", discoveredKm: 18, discoveredPercentage: 4 },
        { cityId: "london", cityName: "Greater London", discoveredKm: 12, discoveredPercentage: 3 },
      ],
    }, {
      entryId: "published",
      displayName: "Explorer",
      totalDiscoveredKm: 10,
      cityCount: 1,
      updatedAt: "2026-09-25",
      cities: [{ cityId: "barcelona", cityName: "Barcelona", discoveredKm: 10, discoveredPercentage: 2 }],
      achievements: ["the-long-way"],
    });

    expect(refreshed.totalDiscoveredKm).toBe(18);
    expect(refreshed.cities.map(city => city.cityId)).toEqual(["barcelona"]);
    expect(refreshed.achievements).toEqual(["the-long-way", "city-hopper"]);
  });

  it("maps database numeric values and ranks the overall board by distance", () => {
    expect(entries[0].totalDiscoveredKm).toBe(12.5);
    expect(entries[0].achievements).toEqual(["the-long-way"]);
    expect(rankedEntries(entries, null).map(entry => entry.displayName)).toEqual(["Leo", "Mara"]);
  });

  it("ranks a city by percentage before discovered distance", () => {
    expect(rankedEntries(entries, "barcelona").map(entry => entry.displayName)).toEqual(["Leo", "Mara"]);
  });

  it("groups explorers by city and sizes the group from their combined kilometres", () => {
    const [barcelona] = cityLeaderboardGroups(entries);
    expect(barcelona.cityName).toBe("Barcelona");
    expect(barcelona.totalDiscoveredKm).toBe(7.2);
    expect(barcelona.explorers.map(({ entry }) => entry.displayName)).toEqual(["Mara", "Leo"]);
    expect(cityLeaderboardGroups(entries).some(group => group.cityName === "Empty City")).toBe(false);
  });

  it("lays city groups out as a complete proportional treemap", () => {
    const layout = cityTreemapLayout([
      { cityId: "a", cityName: "A", totalDiscoveredKm: 75, explorers: [] },
      { cityId: "b", cityName: "B", totalDiscoveredKm: 25, explorers: [] },
    ]);
    expect(layout).toHaveLength(2);
    expect(layout.reduce((area, item) => area + item.width * item.height, 0)).toBeCloseTo(10_000);
    const largestArea = layout[0].width * layout[0].height;
    const smallerArea = layout[1].width * layout[1].height;
    expect(largestArea).toBeGreaterThan(smallerArea);
    expect(largestArea).toBeLessThan(7_000);
  });

  it("matches the full-history snapshot when publishing only selected cities", () => {
    const points: Coordinate[] = Array.from({ length: 4_000 }, (_, index) => {
      const walk = Math.floor(index / 200);
      return {
        lng: (walk < 15 ? 2.10 : -0.15) + (index % 200) * 0.0002,
        lat: (walk < 15 ? 41.36 : 51.49) + walk * 0.0004,
        recordedAt: walk * 86_400_000 + (index % 200) * 10_000,
        walkId: String(walk),
      };
    });
    const cities: CityBoundary[] = [
      { id: "barcelona", name: "Barcelona", fetchedAt: 0, geometry: barcelonaGeometry as CityBoundary["geometry"] },
      {
        id: "private-city", name: "Greater London", fetchedAt: 0,
        geometry: { type: "Polygon", coordinates: [[[-0.2, 51.45], [0, 51.45], [0, 51.6], [-0.2, 51.6], [-0.2, 51.45]]] },
      },
    ];
    const cells = discoveryCellsFromPoints(points);
    const complete = leaderboardSnapshotFromDiscovery(points, cells, cities, "UTC");
    const shared = leaderboardSnapshotForPublication(points, cells, cities, new Set(["barcelona"]), "UTC");

    expect(complete.cities.find(city => city.cityId === "private-city")?.discoveredKm).toBeGreaterThan(0);
    expect(complete.achievements.length).toBeGreaterThan(0);
    expect(shared).toEqual(leaderboardSnapshotForCities(complete, ["barcelona"]));
  });

  it("uses route-based kilometres for both the overall and city values", () => {
    const points: Coordinate[] = [
      { lng: 2.15, lat: 41.38, recordedAt: 1_000, walkId: "walk" },
      { lng: 2.151, lat: 41.381, recordedAt: 2_000, walkId: "walk" },
      { lng: 2.152, lat: 41.382, recordedAt: 3_000, walkId: "walk" },
    ];
    const snapshot = leaderboardSnapshotFromDiscovery(points, discoveryCellsFromPoints(points), [{
      id: "barcelona",
      name: "Barcelona",
      fetchedAt: 1,
      geometry: {
        type: "Polygon",
        coordinates: [[[2.1, 41.3], [2.2, 41.3], [2.2, 41.45], [2.1, 41.45], [2.1, 41.3]]],
      },
    }], "UTC");
    expect(snapshot.cities[0].discoveredKm).toBeGreaterThan(0);
    expect(snapshot.calculationVersion).toBe(3);
    expect(snapshot.totalDiscoveredKm).toBeCloseTo(snapshot.cities[0].discoveredKm);
  });

  it("keeps short city routes when they contain real discovered distance", () => {
    const points: Coordinate[] = [
      { lng: -82.5515, lat: 35.5951, recordedAt: 1_000, walkId: "sparse" },
      { lng: -82.55, lat: 35.596, recordedAt: 2_000, walkId: "sparse" },
    ];
    const cells = discoveryCellsFromPoints([points[0]]);
    const snapshot = leaderboardSnapshotFromDiscovery(points, cells, [{
      id: "asheville",
      name: "Asheville",
      fetchedAt: 1,
      geometry: {
        type: "Polygon",
        coordinates: [[[-82.6, 35.5], [-82.5, 35.5], [-82.5, 35.7], [-82.6, 35.7], [-82.6, 35.5]]],
      },
    }], "UTC");
    expect(snapshot.cities[0].discoveredKm).toBeGreaterThan(0);
    expect(snapshot.totalDiscoveredKm).toBeGreaterThan(0);
  });
});
