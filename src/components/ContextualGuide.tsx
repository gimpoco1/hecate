import { useLayoutEffect, useSyncExternalStore } from "react";
import { AnimatePresence } from "motion/react";
import { useAppTranslation } from "../i18n";
import { CONTEXTUAL_GUIDES, dismissContextualGuides, isGuideDismissed, skipContextualGuides, subscribeToGuides, type ContextualGuideId } from "../contextualGuides";
import { OnboardingTour } from "./OnboardingTour";

/** Introduces a feature where it is used; acknowledging it persists across launches. */
export function ContextualGuide({ topic }: { topic: ContextualGuideId }) {
  useAppTranslation();
  const dismissed = useSyncExternalStore(subscribeToGuides, () => isGuideDismissed(topic), () => true);
  useLayoutEffect(() => {
    if (dismissed) return;
    const targetId = `guide-${topic}`;
    const target = document.querySelector<HTMLElement>(`[data-testid="${targetId}"]`);
    if (!target) throw new Error(`Cannot reveal Hecate guide target: ${targetId}`);
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  }, [topic, dismissed]);

  const guide = CONTEXTUAL_GUIDES[topic];
  return <AnimatePresence>{!dismissed && <OnboardingTour
    targetId={`guide-${topic}`}
    title={guide.title}
    description={guide.description}
    descriptionValues={{}}
    gesture="none"
    onNext={() => dismissContextualGuides([topic])}
    onDismiss={skipContextualGuides}
  />}</AnimatePresence>;
}
