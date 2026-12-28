/**
 * Final visibility of one structure from system state, per-node overrides and isolation
 * (CLAUDE.md §4.4, FR-SYS-02..06, FR-SEL-08..10). Pure and heavily unit-tested.
 */

export interface LayerState {
  visible: boolean;
  /** 0–1. At 0 the layer counts as hidden (FR-SYS-04). */
  opacity: number;
}

export interface NodeOverride {
  visible?: boolean;
  opacity?: number;
}

export interface IsolationState {
  active: boolean;
  /** Leaf structure IDs that stay visible. */
  ids: ReadonlySet<string>;
  /** Show everything else as a faint ghost instead of hiding it. */
  ghost: boolean;
}

/**
 * X-ray (FR-EXP-05): every shown structure outside the core systems becomes faint, so the core
 * (the selection's systems, or the innermost shown system) is seen through it.
 */
export interface XrayState {
  active: boolean;
  coreSystems: ReadonlySet<string>;
  /** Structures kept as they are (the selection's leaves). */
  keep: ReadonlySet<string>;
}

export const XRAY_OPACITY = 0.2;

export interface VisibilityInput {
  structureId: string;
  systems: readonly string[];
  /** Ancestors in the default grouping, nearest first. */
  ancestors: readonly string[];
  systemState: Readonly<Record<string, LayerState>>;
  overrides: Readonly<Record<string, NodeOverride>>;
  isolation: IsolationState;
  xray?: XrayState;
  /** Systems drawn as a faint, non-clickable context (see contextSystems). */
  context?: ReadonlySet<string>;
  /**
   * Other systems that show this structure too (species `alsoShows`, e.g. the eyeballs with the
   * skin). Display only: X-ray, context and loading still go by its own systems.
   */
  shownBy?: readonly string[];
}

export interface ResolvedVisibility {
  visible: boolean;
  opacity: number;
  pickable: boolean;
  ghost: boolean;
}

export const PICK_OPACITY_THRESHOLD = 0.25;
export const GHOST_OPACITY = 0.08;

const HIDDEN: ResolvedVisibility = { visible: false, opacity: 0, pickable: false, ghost: false };

/** Nearest explicit value for a key, walking from the structure up through its ancestors. */
function nearest<K extends keyof NodeOverride>(
  key: K,
  chain: readonly string[],
  overrides: Readonly<Record<string, NodeOverride>>,
): NodeOverride[K] | undefined {
  for (const id of chain) {
    const v = overrides[id]?.[key];
    if (v !== undefined) return v;
  }
  return undefined;
}

export function resolveVisibility(input: VisibilityInput): ResolvedVisibility {
  const { structureId, systems, ancestors, systemState, overrides, isolation, xray, context } =
    input;
  const isShown = (s: LayerState | undefined): s is LayerState => !!s && s.visible && s.opacity > 0;
  const chain = [structureId, ...ancestors];

  // Systems rule (FR-SYS-06): shown if ANY of its systems is shown.
  const shownSystems = systems.map((s) => systemState[s]).filter(isShown);
  // Shown along with another system (alsoShows): fully opaque, as its own system would draw it.
  const alongside = (input.shownBy ?? []).some((s) => isShown(systemState[s]));
  const systemVisible = shownSystems.length > 0 || alongside;
  const systemOpacity = shownSystems.length
    ? shownSystems.reduce((m, s) => Math.max(m, s.opacity), 0)
    : 1;

  // A node's own setting overrides its parent's, and any explicit setting overrides the system.
  const visible = nearest("visible", chain, overrides) ?? systemVisible;
  const opacity = nearest("opacity", chain, overrides) ?? (systemVisible ? systemOpacity : 1);
  const faded =
    xray?.active && !xray.keep.has(structureId) && !systems.some((s) => xray.coreSystems.has(s))
      ? Math.min(opacity, XRAY_OPACITY)
      : opacity;
  const base: ResolvedVisibility =
    visible && faded > 0
      ? {
          visible: true,
          opacity: faded,
          pickable: faded >= PICK_OPACITY_THRESHOLD,
          ghost: false,
        }
      : HIDDEN;

  if (!isolation.active) {
    // Context: a hidden structure of a context system shows as a ghost, unless it is itself
    // (or an ancestor is) explicitly hidden.
    if (
      !base.visible &&
      context?.size &&
      systems.some((s) => context.has(s)) &&
      nearest("visible", chain, overrides) !== false
    )
      return { visible: true, opacity: GHOST_OPACITY, pickable: false, ghost: true };
    return base;
  }
  // Isolated structures are always shown, even if a layer would hide them.
  if (isolation.ids.has(structureId)) {
    const op = base.visible ? base.opacity : 1;
    return { visible: true, opacity: op, pickable: op >= PICK_OPACITY_THRESHOLD, ghost: false };
  }
  if (isolation.ghost && base.visible)
    return { visible: true, opacity: GHOST_OPACITY, pickable: false, ghost: true };
  return HIDDEN;
}

/**
 * Systems X-ray keeps solid: those of the selection; with no selection, the innermost shown system
 * (by the species' depth layers, outermost first). Pure.
 */
export function xrayCoreSystems(input: {
  selectedSystems: readonly string[];
  shownSystems: readonly string[];
  /** Innermost depth-layer index of each system (higher = deeper); missing = outermost. */
  depthOf: (systemId: string) => number;
}): Set<string> {
  if (input.selectedSystems.length) return new Set(input.selectedSystems);
  if (!input.shownSystems.length) return new Set();
  const deepest = Math.max(...input.shownSystems.map(input.depthOf));
  return new Set(input.shownSystems.filter((s) => input.depthOf(s) === deepest));
}

/**
 * Systems shown as faint context (owner review 2026-12-24): when every shown system asks for
 * context and none of those context systems is shown. Empty when turned off. Pure.
 */
export function contextSystems(input: {
  systems: readonly { id: string; context?: readonly string[] | undefined }[];
  systemState: Readonly<Record<string, LayerState>>;
  enabled: boolean;
}): Set<string> {
  if (!input.enabled) return new Set();
  const shown = input.systems.filter((s) => {
    const st = input.systemState[s.id];
    return !!st && st.visible && st.opacity > 0;
  });
  if (!shown.length || shown.some((s) => !s.context?.length)) return new Set();
  const wanted = new Set(shown.flatMap((s) => s.context ?? []));
  if (shown.some((s) => wanted.has(s.id))) return new Set();
  return wanted;
}
