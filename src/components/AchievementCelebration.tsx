import { SheetDialog } from "./SheetDialog";
import { ContextualGuide } from "./ContextualGuide";
import { useEffect, useRef, useState } from "react";
import { successHaptic } from "../haptics";
import { MapRewardPreview } from "./MapRewardPreview";
import { MAP_REWARDS, type MapReward } from "../goalRewards";
import { t, useAppTranslation } from "../i18n";
import type { AchievementEvaluation, PersonalAchievementDefinition } from "../achievements";
import { AchievementArtwork } from "./AchievementArtwork";

export function AchievementCelebration({
  achievement,
  progressText,
  onDismiss,
  onSelectMapReward,
  onViewMapReward,
}: {
  achievement: PersonalAchievementDefinition;
  progressText: AchievementEvaluation["progressText"] | undefined;
  onSelectMapReward: (reward: MapReward) => void;
  onViewMapReward: (reward: MapReward) => void;
  onDismiss: () => void;
}) {
  useAppTranslation();
  const [showMap, setShowMap] = useState(false);
  const celebratedId = useRef<string | null>(null);
  useEffect(() => {
    if (celebratedId.current === achievement.id) return;
    celebratedId.current = achievement.id;
    successHaptic();
  }, [achievement.id]);
  const reward = MAP_REWARDS.find(item => item.goal === achievement.id);
  if (showMap && reward) return <MapRewardReveal reward={reward} onSelectMapReward={onSelectMapReward} onDismiss={onDismiss} />;

  return (
    <SheetDialog className="achievement-celebration-backdrop" describedBy="achievement-celebration-description" labelledBy="achievement-celebration-title" onDismiss={onDismiss}>
      <section
        className="achievement-celebration"
      >
        <div className="achievement-celebration__burst" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
        <div className="achievement-celebration__eyebrow">{t("Achievement unlocked")}</div>
        <div className="achievement-celebration__artwork" data-testid="guide-unlock">
          <AchievementArtwork
            image={achievement.image}
            title={achievement.title}
            size={132}
          />
        </div>
        <h2 id="achievement-celebration-title">{achievement.title}</h2>
        <p id="achievement-celebration-description">
          {progressText ? t(progressText.key, progressText.values) : achievement.description}
        </p>
        <ContextualGuide topic="unlock" />
        <button type="button" data-testid="achievement-celebration-dismiss" onClick={() => {
          if (reward) {
            onViewMapReward(reward.id);
            setShowMap(true);
          } else onDismiss();
        }} autoFocus>
          {reward ? t("Reveal map") : t("Keep exploring")}
        </button>
      </section>
    </SheetDialog>
  );
}

export function MapRewardReveal({ reward, onSelectMapReward, onDismiss }: {
  reward: (typeof MAP_REWARDS)[number];
  onSelectMapReward: (reward: MapReward) => void;
  onDismiss: () => void;
}) {
  useAppTranslation();
  return <SheetDialog className="achievement-celebration-backdrop" labelledBy="map-reward-reveal-title" onDismiss={onDismiss}>
    <section className="achievement-celebration map-reward-reveal" data-testid="map-reward-reveal">
      <div className="achievement-celebration__eyebrow">{t("Map appearances")}</div>
      <h2 id="map-reward-reveal-title">{t("{{value0}} unlocked!", { value0: t(reward.title) })}</h2>
      <MapRewardPreview reward={reward} />
      <button type="button" data-testid="reveal-select" autoFocus onClick={() => { onSelectMapReward(reward.id); onDismiss(); }}>{t("Select")}</button>
      <button type="button" className="map-reward-reveal__later" data-testid="reveal-later" onClick={onDismiss}>{t("Maybe later")}</button>
    </section>
  </SheetDialog>;
}
