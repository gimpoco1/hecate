import { useState } from "react";
import { personalAchievementDefinition } from "../achievements";
import { worldLevelLabel } from "../badges";
import type { DiscoveryUpdate } from "../discoveryUpdates";
import { formatDistance } from "../distanceFormat";
import { selectionHaptic } from "../haptics";
import { t, useAppTranslation } from "../i18n";
import { AchievementArtwork } from "./AchievementArtwork";
import { ChevronIcon, StarIcon, XIcon } from "./Icons";
import { SheetDialog } from "./SheetDialog";
import { WorldMilestoneIcon } from "./WorldMilestones";

function updateDetails(item: DiscoveryUpdate) {
  switch (item.kind) {
    case "record":
      return { title: t("Most new ground"), detail: [formatDistance(item.journey.newGroundKm), ...item.journey.cityNames].join(" · "), icon: <StarIcon size={20} /> };
    case "level":
      return { title: item.level.title, detail: worldLevelLabel(item.level), icon: <WorldMilestoneIcon icon={item.level.icon} /> };
    case "city":
      return { title: item.milestone.title, detail: item.milestone.cityName, icon: <AchievementArtwork image={item.milestone.image} title={item.milestone.title} size={30} /> };
    case "reward": {
      const badge = personalAchievementDefinition(item.reward.goal);
      return {
        title: item.achievement ? badge.title : t(item.reward.title),
        detail: item.appearance ? item.achievement ? t("New map · {{name}}", { name: t(item.reward.title) }) : t("Map appearances") : t("Achievement unlocked"),
        icon: <AchievementArtwork image={badge.image} title={badge.title} size={30} />,
      };
    }
  }
}

type Props = {
  items: DiscoveryUpdate[];
  onReview: (item: DiscoveryUpdate) => void;
  onDismiss: (items: DiscoveryUpdate[]) => void;
};

export function DiscoveryUpdates({ items, onReview, onDismiss }: Props) {
  useAppTranslation();
  const [open, setOpen] = useState(false);
  return <>
    <button className="discovery-pill" type="button" data-testid="discovery-updates" aria-haspopup="dialog"
      onClick={() => { selectionHaptic(); setOpen(true); }}>
      <span aria-hidden="true">✦</span>{t("What's new")}<strong>{items.length}</strong>
    </button>
    {open && <SheetDialog className="sheet-backdrop" labelledBy="discovery-updates-title" onDismiss={() => setOpen(false)}>
      <section className="sheet discovery-updates" onClick={event => event.stopPropagation()}>
        <button type="button" className="icon-button sheet__close" data-testid="updates-close" aria-label={t("Close")} onClick={() => setOpen(false)}><XIcon /></button>
        <h2 id="discovery-updates-title">{t("What's new")}</h2>
        <p>{t("Here’s what you’ve unlocked.")}</p>
        <div className="account-activity-grid">
          {items.map(item => {
            const { title, detail, icon } = updateDetails(item);
            return <div className="discovery-update" key={item.id}>
              <button type="button" className="account-feature-tile" data-testid={`update-${item.id}`}
                onClick={() => { setOpen(false); onReview(item); }}>
                <span className="account-feature-tile__mark" aria-hidden="true">{icon}</span>
                <strong>{title}<small>{detail}</small></strong>
                <ChevronIcon size={15} strokeWidth={2.3} />
              </button>
              <button type="button" className="icon-button" data-testid={`dismiss-${item.id}`}
                aria-label={t("Dismiss {{name}}", { name: title })} onClick={() => onDismiss([item])}><XIcon size={16} /></button>
            </div>;
          })}
        </div>
        {items.length > 1 && <button className="updates-dismiss" type="button" data-testid="updates-dismiss-all" onClick={() => onDismiss(items)}>{t("Dismiss all")}</button>}
      </section>
    </SheetDialog>}
  </>;
}
