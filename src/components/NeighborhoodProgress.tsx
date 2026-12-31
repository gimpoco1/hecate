import { useMemo } from "react";
import { formatDiscoveryPercentage } from "../cityProgressFormat";
import { neighborhoodCoverage, NEIGHBORHOOD_RADIUS_M } from "../geo";
import { t, useAppTranslation } from "../i18n";
import type { Coordinate, DiscoveryCell } from "../types";

type Props = { cells: DiscoveryCell[]; center: Pick<Coordinate, "lng" | "lat"> };

export function NeighborhoodProgress({ cells, center }: Props) {
  useAppTranslation();
  const percentage = useMemo(() => neighborhoodCoverage(cells, center), [cells, center]);
  return <section className="neighborhood-progress" data-testid="neighborhood-progress">
    <div>
      <strong>{t("Neighborhood discovery")}</strong>
      <p>{t("Within {{radius}} m of the map center", { radius: NEIGHBORHOOD_RADIUS_M })}</p>
    </div>
    <strong>{formatDiscoveryPercentage(percentage)}</strong>
    <progress max={100} value={percentage} aria-label={t("Neighborhood discovery")} />
  </section>;
}
