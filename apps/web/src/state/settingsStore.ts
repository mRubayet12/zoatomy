import { create } from "zustand";
import { readJson, writeJson } from "@/lib/storage";

/** Quality profiles (CLAUDE.md §8.4). */
export type QualityProfile = "high" | "standard" | "low";

export interface QualitySettings {
  /** Resolution cap. The canvas renders at min(devicePixelRatio, maxDpr): native Retina sharpness. */
  maxDpr: number;
  /**
   * Multisample anti-aliasing samples for the post-processing buffer (0 = off). Real geometric
   * edge AA; SMAA is not stacked on top because it softens edges (ADR 0007).
   */
  msaa: 0 | 4 | 8;
  /** FXAA instead of MSAA (Low tier only: cheap, slightly soft). */
  fxaa: boolean;
}

export const QUALITY: Record<QualityProfile, QualitySettings> = {
  high: { maxDpr: 3, msaa: 8, fxaa: false },
  standard: { maxDpr: 2, msaa: 4, fxaa: false },
  low: { maxDpr: 1.5, msaa: 0, fxaa: true },
};

interface Saved {
  qualityOverride: QualityProfile | null;
  onboardingDismissed: boolean;
  /** Faint context systems behind a system viewed alone (owner review 2026-12-24). */
  showContext: boolean;
}

interface SettingsState extends Saved {
  /** Profile chosen from the device (set once by the engine). */
  detectedQuality: QualityProfile;
  /** Temporary downgrade by the adaptive monitor, cleared when performance recovers. */
  adaptiveDowngrade: boolean;
  setDetectedQuality: (q: QualityProfile) => void;
  setQualityOverride: (q: QualityProfile | null) => void;
  setAdaptiveDowngrade: (v: boolean) => void;
  dismissOnboarding: () => void;
  setShowContext: (v: boolean) => void;
}

const KEY = "zoatomy.settings.v1";
const saved = readJson<Partial<Saved>>(KEY, {});

export const useSettingsStore = create<SettingsState>()((set) => ({
  qualityOverride: saved.qualityOverride ?? null,
  onboardingDismissed: saved.onboardingDismissed ?? false,
  showContext: saved.showContext ?? true,
  detectedQuality: "standard",
  adaptiveDowngrade: false,
  setDetectedQuality: (detectedQuality) => set({ detectedQuality }),
  setQualityOverride: (qualityOverride) => set({ qualityOverride }),
  setAdaptiveDowngrade: (adaptiveDowngrade) => set({ adaptiveDowngrade }),
  dismissOnboarding: () => set({ onboardingDismissed: true }),
  setShowContext: (showContext) => set({ showContext }),
}));

useSettingsStore.subscribe((s) =>
  writeJson(KEY, {
    qualityOverride: s.qualityOverride,
    onboardingDismissed: s.onboardingDismissed,
    showContext: s.showContext,
  } satisfies Saved),
);

/** The profile in effect: user override, else detected, one step lower while adaptively downgraded. */
export function effectiveQuality(
  s: Pick<SettingsState, "qualityOverride" | "detectedQuality" | "adaptiveDowngrade">,
): QualityProfile {
  const base = baseQuality(s);
  if (!s.adaptiveDowngrade || s.qualityOverride) return base;
  return base === "high" ? "standard" : "low";
}

/** The profile before any adaptive downgrade (user override, else detected). */
export function baseQuality(
  s: Pick<SettingsState, "qualityOverride" | "detectedQuality">,
): QualityProfile {
  return s.qualityOverride ?? s.detectedQuality;
}

/**
 * Resolution follows the base profile only: adaptive downgrades drop effects, never sharpness
 * (owner request, ADR 0007). Phones are detected as Low, so their cap is already modest.
 */
export function targetDpr(
  s: Pick<SettingsState, "qualityOverride" | "detectedQuality">,
  devicePixelRatio: number,
): number {
  return Math.min(devicePixelRatio || 1, QUALITY[baseQuality(s)].maxDpr);
}

/** Device heuristic: renderer string and touch/screen hints. No network, no fingerprinting storage. */
export function detectQuality(info: {
  renderer: string;
  mobile: boolean;
  maxTextureSize: number;
  /** Touch-capable device (iPadOS Safari reports the same "Apple GPU" string as a Mac). */
  touch?: boolean;
}): QualityProfile {
  if (info.mobile) return "low";
  const r = info.renderer.toLowerCase();
  if (/swiftshader|llvmpipe|software/.test(r)) return "low";
  // Discrete GPUs and every Apple silicon Mac (Chrome: "Apple M1…"; Safari: "Apple GPU").
  if (/nvidia|geforce|rtx|radeon rx|radeon pro|apple m\d/.test(r)) return "high";
  if (/apple gpu/.test(r) && !info.touch) return "high";
  return "standard";
}
