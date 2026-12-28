import { DropdownMenu } from "radix-ui";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { localize, t } from "@/i18n/t";
import { summarizeLoading, useLoadingStore } from "@/state/loadingStore";
import { contextSystems } from "@/state/resolveVisibility";
import { useSettingsStore } from "@/state/settingsStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { defaultNodeOverrides, presetOverrides, useVisibilityStore } from "@/state/visibilityStore";
import { OpacitySlider } from "@/ui/components/OpacitySlider";

/** Stable empty list for store selectors (a fresh [] each call would re-render forever). */
const EMPTY: never[] = [];

/**
 * System toggles, per-system opacity (FR-SYS-02, FR-SYS-04) and presets (FR-SYS-08), built from the
 * species manifest (FR-SPC-02).
 */
export function SystemList() {
  const systems = useSpeciesStore((s) => s.catalog?.manifest.systems) ?? EMPTY;
  const state = useVisibilityStore((s) => s.systems);
  const setVisible = useVisibilityStore((s) => s.setSystemVisible);
  const setOpacity = useVisibilityStore((s) => s.setSystemOpacity);
  const presets = useSpeciesStore((s) => s.catalog?.manifest.presets) ?? EMPTY;
  const applyPreset = (id: string) => {
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    useVisibilityStore.getState().applyPreset(
      preset.systems.map((p) => ({ system: p.system, visible: p.visible, opacity: p.opacity })),
      presetOverrides(defaultNodeOverrides(systems), preset.nodes),
    );
  };
  // Faint context behind a system viewed alone (owner review 2026-12-24): offered whenever it
  // would apply, so it can be turned back on.
  const showContext = useSettingsStore((s) => s.showContext);
  const setShowContext = useSettingsStore((s) => s.setShowContext);
  const contextNames = [...contextSystems({ systems, systemState: state, enabled: true })]
    .map((id) => systems.find((s) => s.id === id))
    .flatMap((s) => (s ? [localize(s.name)] : []));
  const catalogChunks = useSpeciesStore((s) => s.catalog?.chunks) ?? EMPTY;
  const loading = useLoadingStore((s) => s.chunks);
  /** Download progress of a system's chunks while any is loading (FR-SYS-07), else null. */
  const progressOf = (systemId: string): number | null => {
    const mine = Object.fromEntries(
      catalogChunks
        .filter((c) => (c.systems as string[]).includes(systemId) && loading[c.id])
        .map((c) => [c.id, loading[c.id]!]),
    );
    const sum = summarizeLoading(mine);
    return sum.loading ? Math.round(sum.fraction * 100) : null;
  };

  return (
    <section aria-labelledby="systems-heading" className="border-b border-border px-3 py-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2
          id="systems-heading"
          className="text-xs font-semibold tracking-wide text-fg-subtle uppercase"
        >
          {t("layers.heading")}
        </h2>
        {presets.length > 0 && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger
              className="flex h-6 items-center gap-1 rounded-control px-1.5 text-xs text-fg-muted transition-colors duration-150 outline-none hover:bg-white/[0.06] hover:text-fg focus-visible:ring-2 focus-visible:ring-accent"
              data-testid="presets-trigger"
            >
              {t("layers.presets")}
              <ChevronDown size={12} aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="glass-strong z-50 min-w-52 animate-pop data-[state=closed]:animate-none rounded-panel p-1"
              >
                {presets.map((p) => (
                  <DropdownMenu.Item
                    key={p.id}
                    onSelect={() => applyPreset(p.id)}
                    className="flex h-8 cursor-pointer items-center rounded-control px-2 text-sm text-fg transition-colors duration-100 outline-none data-[highlighted]:bg-white/8"
                  >
                    {localize(p.label)}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </div>
      <ul className="space-y-0.5" data-testid="system-list">
        {systems.map((sys) => {
          const name = localize(sys.name);
          const visible = state[sys.id]?.visible ?? true;
          const progress = progressOf(sys.id);
          return (
            <li key={sys.id}>
              <label className="flex h-8 cursor-pointer items-center gap-2.5 rounded-control px-1 text-[13px] transition-colors duration-150 hover:bg-white/[0.05]">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={visible}
                  onChange={(e) => setVisible(sys.id, e.target.checked)}
                />
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full ring-1 ring-black/40"
                  style={{ backgroundColor: sys.colorSwatch }}
                />
                <span className={`flex-1 truncate ${visible ? "text-fg" : "text-fg-subtle"}`}>
                  {name}
                </span>
                {progress !== null && (
                  <span
                    className="text-[11px] text-fg-subtle tabular-nums"
                    data-testid={`system-loading-${sys.id}`}
                  >
                    {t("layers.loading", { percent: progress })}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="text-fg-subtle peer-focus-visible:rounded peer-focus-visible:outline-2 peer-focus-visible:outline-accent"
                >
                  {visible ? <Eye size={16} /> : <EyeOff size={16} />}
                </span>
              </label>
              {visible && (
                <div className="pr-1 pb-1 pl-6">
                  <OpacitySlider
                    label={t("layers.opacity", { name })}
                    value={state[sys.id]?.opacity ?? 1}
                    onChange={(v) => setOpacity(sys.id, v)}
                    testId={`system-opacity-${sys.id}`}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {contextNames.length > 0 && (
        <label
          className="mt-1 flex min-h-8 cursor-pointer items-center gap-2.5 rounded-control px-1 text-[13px] text-fg-muted transition-colors duration-150 hover:bg-white/[0.05]"
          data-testid="context-toggle"
        >
          <input
            type="checkbox"
            className="size-3.5 shrink-0 accent-accent"
            checked={showContext}
            onChange={(e) => setShowContext(e.target.checked)}
          />
          <span className="flex-1">{t("layers.context", { names: contextNames.join(", ") })}</span>
        </label>
      )}
    </section>
  );
}
