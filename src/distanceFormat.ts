import { formatNumber } from "./i18n";

export function formatDistance(distance: number): string {
  if (distance < 1) return `${Math.round(distance * 1000)} m`;
  return `${formatNumber(distance, distance >= 10 ? 1 : 2)} km`;
}
