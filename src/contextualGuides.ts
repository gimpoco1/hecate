import type { TranslationKey } from "./i18n";

export const CONTEXTUAL_GUIDES = {
  unlock: {
    title: "Celebrate your exploration",
    description: "This badge celebrates your recorded exploration. Open Profile, then Achievements to see your earned badges and what you can unlock next.",
  },
  achievements: {
    title: "Find your next challenge",
    description: "Earned badges mark completed challenges. Progress on locked badges shows what is still needed. Record journeys to work towards your next achievement.",
  },
  recap: {
    title: "See what this journey revealed",
    description: "Travelled distance includes your whole journey. New ground counts only places you had not revealed before. Revisiting familiar streets can mean no new ground. Use View on map to revisit your route.",
  },
} as const satisfies Record<string, { title: TranslationKey; description: TranslationKey }>;
export type ContextualGuideId = keyof typeof CONTEXTUAL_GUIDES;
const CHANGE_EVENT = "hecate:contextual-guides-change";
const topics = Object.keys(CONTEXTUAL_GUIDES) as ContextualGuideId[];

export function subscribeToGuides(refresh: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(CHANGE_EVENT, refresh);
    window.removeEventListener("storage", refresh);
  };
}

function contextualGuideStorageKey(id: ContextualGuideId): string {
  // Legacy requests could survive Skip tour, so only honor fresh tour completions.
  return `hecate.contextual-guide.v2.${id}`;
}

export function contextualGuideDismissed(value: string | null): boolean {
  if (value === "requested") return false;
  if (value === null || value === "dismissed") return true;
  throw new TypeError(`Invalid Hecate contextual guide preference: ${value}`);
}

export function isGuideDismissed(topic: ContextualGuideId): boolean {
  return contextualGuideDismissed(localStorage.getItem(contextualGuideStorageKey(topic)));
}

export function requestContextualGuides(): void {
  for (const topic of topics) localStorage.setItem(contextualGuideStorageKey(topic), "requested");
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function dismissContextualGuides(ids: readonly ContextualGuideId[]): void {
  for (const topic of ids) localStorage.removeItem(contextualGuideStorageKey(topic));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function skipContextualGuides(): void {
  dismissContextualGuides(topics);
}
