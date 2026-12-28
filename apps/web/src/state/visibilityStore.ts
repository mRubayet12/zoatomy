import { create } from "zustand";
import type { LayerState, NodeOverride } from "./resolveVisibility";

interface IsolationSnapshot {
  systems: Record<string, LayerState>;
  overrides: Record<string, NodeOverride>;
}

interface VisibilityState {
  systems: Record<string, LayerState>;
  overrides: Record<string, NodeOverride>;
  isolation: {
    active: boolean;
    ids: ReadonlySet<string>;
    ghost: boolean;
    snapshot: IsolationSnapshot | null;
  };

  /**
   * `visible` (from a deep link) lists exactly the shown systems. Otherwise each system uses its
   * manifest default (`defaultVisible`, true when absent).
   */
  initSystems: (
    systemIds: readonly string[],
    visible?: Readonly<Record<string, LayerState>>,
    defaults?: Readonly<Record<string, boolean>>,
    /** Starting node overrides from the manifest (defaultNodeOverrides). */
    nodeDefaults?: Readonly<Record<string, NodeOverride>>,
  ) => void;
  setSystemVisible: (systemId: string, visible: boolean) => void;
  setSystemOpacity: (systemId: string, opacity: number) => void;
  /** Sets a node's visibility and clears overrides below it, so the whole subtree follows (FR-SYS-05). */
  setNodeVisible: (nodeId: string, visible: boolean, descendantIds: readonly string[]) => void;
  /**
   * Sets a node's opacity (FR-SYS-05; `null` clears it) and clears opacity overrides below it, so
   * the whole subtree follows.
   */
  setNodeOpacity: (
    nodeId: string,
    opacity: number | null,
    descendantIds: readonly string[],
  ) => void;
  /**
   * Applies a preset (FR-SYS-08): listed systems take its visibility and opacity, unlisted ones are
   * hidden; node overrides go back to the species defaults. Exits isolation. Camera untouched.
   */
  applyPreset: (
    systems: readonly { system: string; visible: boolean; opacity: number }[],
    nodeDefaults: Readonly<Record<string, NodeOverride>>,
  ) => void;
  /** Show all (Shift+H, FR-SEL-09): clears overrides and shows every system. */
  showAll: () => void;
  isolate: (leafIds: readonly string[], ghost?: boolean) => void;
  /** Returns to exactly the state before isolation (FR-SEL-10). */
  exitIsolation: () => void;
}

const noIsolation = { active: false, ids: new Set<string>(), ghost: false, snapshot: null };

export const useVisibilityStore = create<VisibilityState>()((set, get) => ({
  systems: {},
  overrides: {},
  isolation: noIsolation,

  initSystems: (systemIds, visible, defaults, nodeDefaults) =>
    set({
      systems: Object.fromEntries(
        systemIds.map((id) => [
          id,
          visible?.[id] ?? { visible: visible ? false : (defaults?.[id] ?? true), opacity: 1 },
        ]),
      ),
      overrides: { ...nodeDefaults },
      isolation: noIsolation,
    }),

  setSystemVisible: (systemId, visible) =>
    set((s) => ({
      systems: { ...s.systems, [systemId]: { opacity: 1, ...s.systems[systemId], visible } },
    })),

  setSystemOpacity: (systemId, opacity) =>
    set((s) => ({
      systems: {
        ...s.systems,
        [systemId]: {
          visible: true,
          ...s.systems[systemId],
          opacity: Math.min(1, Math.max(0, opacity)),
        },
      },
    })),

  setNodeVisible: (nodeId, visible, descendantIds) =>
    set((s) => {
      const overrides = { ...s.overrides };
      for (const d of descendantIds) {
        const o = overrides[d];
        if (!o) continue;
        const { visible: _v, ...rest } = o;
        if (Object.keys(rest).length) overrides[d] = rest;
        else delete overrides[d];
      }
      overrides[nodeId] = { ...overrides[nodeId], visible };
      return { overrides };
    }),

  setNodeOpacity: (nodeId, opacity, descendantIds) =>
    set((s) => {
      const overrides = { ...s.overrides };
      const drop = (id: string) => {
        const o = overrides[id];
        if (!o) return;
        const { opacity: _o, ...rest } = o;
        if (Object.keys(rest).length) overrides[id] = rest;
        else delete overrides[id];
      };
      descendantIds.forEach(drop);
      drop(nodeId);
      if (opacity !== null)
        overrides[nodeId] = { ...overrides[nodeId], opacity: Math.min(1, Math.max(0, opacity)) };
      return { overrides };
    }),

  applyPreset: (systems, nodeDefaults) =>
    set((s) => ({
      systems: Object.fromEntries(
        Object.keys(s.systems).map((id) => {
          const p = systems.find((x) => x.system === id);
          return [
            id,
            p ? { visible: p.visible, opacity: p.opacity } : { visible: false, opacity: 1 },
          ];
        }),
      ),
      overrides: { ...nodeDefaults },
      isolation: noIsolation,
    })),

  showAll: () =>
    set((s) => ({
      systems: Object.fromEntries(
        Object.entries(s.systems).map(([id, st]) => [
          id,
          { ...st, visible: true, opacity: st.opacity || 1 },
        ]),
      ),
      overrides: {},
      isolation: noIsolation,
    })),

  isolate: (leafIds, ghost = true) => {
    const s = get();
    const snapshot = s.isolation.snapshot ?? { systems: s.systems, overrides: s.overrides };
    set({ isolation: { active: true, ids: new Set(leafIds), ghost, snapshot } });
  },

  exitIsolation: () => {
    const snap = get().isolation.snapshot;
    set(snap ? { ...snap, isolation: noIsolation } : { isolation: noIsolation });
  },
}));

/** Starting node overrides from a species manifest: default-hidden nodes and default opacities. */
export function defaultNodeOverrides(
  systems: readonly {
    defaultHiddenNodes?: readonly string[] | undefined;
    defaultNodeOpacity?: readonly { node: string; opacity: number }[] | undefined;
  }[],
): Record<string, NodeOverride> {
  const out: Record<string, NodeOverride> = {};
  for (const s of systems) {
    for (const id of s.defaultHiddenNodes ?? []) out[id] = { ...out[id], visible: false };
    for (const { node, opacity } of s.defaultNodeOpacity ?? [])
      out[node] = { ...out[node], opacity };
  }
  return out;
}

/**
 * Node overrides for a preset (FR-SYS-08): the species' node defaults, then the preset's own nodes
 * on top (e.g. "Surface anatomy" shows the eyeballs while their system stays hidden).
 */
export function presetOverrides(
  nodeDefaults: Readonly<Record<string, NodeOverride>>,
  nodes: readonly { node: string; visible: boolean; opacity?: number | undefined }[] | undefined,
): Record<string, NodeOverride> {
  const out: Record<string, NodeOverride> = { ...nodeDefaults };
  for (const n of nodes ?? [])
    out[n.node] = {
      ...out[n.node],
      visible: n.visible,
      ...(n.opacity !== undefined ? { opacity: n.opacity } : {}),
    };
  return out;
}
