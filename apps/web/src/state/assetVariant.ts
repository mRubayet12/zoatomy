import type { LayoutMode } from "./uiStore";
import type { QualityProfile } from "./settingsStore";

/**
 * Whether to download the lighter "lite" chunk variants (ADR 0017): phones and tablets get the
 * simplified skeleton so the default scene loads faster on a mobile network; desktops get the full,
 * smoothed one. The user's quality choice wins: Low always takes lite, High or Standard never does.
 * Decided once when the first chunk loads, so one session never mixes variants.
 */
export function prefersLiteAssets(input: {
  qualityOverride: QualityProfile | null;
  layout: LayoutMode;
  coarsePointer: boolean;
}): boolean {
  if (input.qualityOverride === "low") return true;
  if (input.qualityOverride) return false;
  return input.layout === "phone" || input.coarsePointer;
}
