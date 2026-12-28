import { DropdownMenu } from "radix-ui";
import {
  Box,
  Crosshair,
  Ellipsis,
  Expand,
  House,
  Languages,
  ScanEye,
  Scissors,
  Tag,
} from "lucide-react";
import { localize, t } from "@/i18n/t";
import { useCameraStore } from "@/state/cameraStore";
import { useLabelsStore } from "@/state/labelsStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import { useUiStore } from "@/state/uiStore";
import { IconButton } from "@/ui/components/IconButton";

/** Stable empty list for store selectors (a fresh [] each call would re-render forever). */
const EMPTY: never[] = [];

/** Floating pill toolbar, bottom center of the viewport (CLAUDE.md §3.1). */
export function ViewportToolbar() {
  const views = useSpeciesStore((s) => s.catalog?.manifest.views) ?? EMPTY;
  const hasSelection = useSelectionStore((s) => s.selectedIds.length > 0);
  const request = useCameraStore((s) => s.request);
  const xray = useToolsStore((s) => s.xray);
  const labels = useLabelsStore((s) => s.enabled);
  const latin = useLabelsStore((s) => s.latin);
  const cutOn = useToolsStore((s) => s.cut.active);
  const explodeOn = useToolsStore((s) => s.explodePanel);
  const phone = useUiStore((s) => s.layout === "phone");

  if (phone) return <CompactToolbar />;

  return (
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      className="pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-pill glass px-1.5 py-1"
    >
      <IconButton
        label={t("toolbar.reset")}
        shortcut="R"
        onClick={() => request({ type: "reset" })}
      >
        <House size={16} />
      </IconButton>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <IconButton label={t("toolbar.views")} shortcut="1–6">
            <Box size={16} />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side="top"
            sideOffset={8}
            className="glass-strong z-50 min-w-48 animate-pop data-[state=closed]:animate-none rounded-panel p-1"
          >
            {views.map((v) => (
              <DropdownMenu.Item
                key={v.id}
                onSelect={() => request({ type: "view", viewId: v.id })}
                className="flex h-8 cursor-pointer items-center justify-between gap-6 rounded-control px-2 text-sm text-fg transition-colors duration-100 outline-none data-[highlighted]:bg-white/8"
              >
                {localize(v.label)}
                {v.shortcut && <kbd className="font-sans text-xs text-fg-subtle">{v.shortcut}</kbd>}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <IconButton
        label={t("toolbar.focus")}
        shortcut="F"
        disabled={!hasSelection}
        onClick={() => request({ type: "focus", ids: useSelectionStore.getState().selectedIds })}
      >
        <Crosshair size={16} />
      </IconButton>
      <IconButton
        label={t("toolbar.xray")}
        shortcut="X"
        pressed={xray}
        onClick={() => useToolsStore.getState().toggleXray()}
      >
        <ScanEye size={16} />
      </IconButton>
      <IconButton
        label={t("toolbar.cut")}
        shortcut="C"
        pressed={cutOn}
        onClick={() => useToolsStore.getState().toggleCut()}
        data-testid="cut-toggle"
      >
        <Scissors size={16} />
      </IconButton>
      <IconButton
        label={t("toolbar.explode")}
        shortcut="E"
        pressed={explodeOn}
        onClick={() => useToolsStore.getState().toggleExplode()}
        data-testid="explode-toggle"
      >
        <Expand size={16} />
      </IconButton>
      <IconButton
        label={t("toolbar.labels")}
        shortcut="L"
        pressed={labels}
        onClick={() => useLabelsStore.getState().toggle()}
        data-testid="labels-toggle"
      >
        <Tag size={16} />
      </IconButton>
      {labels && (
        <IconButton
          label={t("toolbar.latin")}
          shortcut="Shift L"
          pressed={latin}
          onClick={() => useLabelsStore.getState().toggleLatin()}
          data-testid="labels-latin"
        >
          {/* An icon, not the letters "La": the name is the label alone (WCAG 2.5.3). */}
          <Languages size={16} aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

const ITEM =
  "flex h-10 cursor-pointer items-center justify-between gap-6 rounded-control px-3 text-sm text-fg outline-none transition-colors duration-100 data-[disabled]:cursor-default data-[disabled]:opacity-40 data-[highlighted]:bg-white/8";

/**
 * Phone toolbar (CLAUDE.md §3.2): reset plus a "More" menu with views, focus, X-ray and help.
 * Top right of the viewport, clear of the bottom sheet; 40 px touch targets.
 */
function CompactToolbar() {
  const views = useSpeciesStore((s) => s.catalog?.manifest.views) ?? EMPTY;
  const hasSelection = useSelectionStore((s) => s.selectedIds.length > 0);
  const request = useCameraStore((s) => s.request);
  const xray = useToolsStore((s) => s.xray);
  const labels = useLabelsStore((s) => s.enabled);
  const latin = useLabelsStore((s) => s.latin);
  const cutOn = useToolsStore((s) => s.cut.active);
  const explodeOn = useToolsStore((s) => s.explodePanel);
  return (
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      className="pointer-events-auto absolute top-3 right-3 flex items-center gap-0.5 rounded-pill glass px-1 py-1"
    >
      <IconButton label={t("toolbar.reset")} onClick={() => request({ type: "reset" })}>
        <House size={18} />
      </IconButton>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <IconButton label={t("toolbar.more")}>
            <Ellipsis size={18} />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            className="glass-strong z-50 min-w-56 animate-pop data-[state=closed]:animate-none rounded-panel p-1"
          >
            <DropdownMenu.Item
              disabled={!hasSelection}
              onSelect={() =>
                request({ type: "focus", ids: useSelectionStore.getState().selectedIds })
              }
              className={ITEM}
            >
              {t("toolbar.focus")}
            </DropdownMenu.Item>
            <DropdownMenu.CheckboxItem
              checked={xray}
              onCheckedChange={(v) => useToolsStore.getState().setXray(v === true)}
              className={ITEM}
            >
              {t("toolbar.xray")}
              <span aria-hidden="true" className="text-xs text-fg-subtle">
                {xray ? "✓" : ""}
              </span>
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem
              checked={cutOn}
              onCheckedChange={() => useToolsStore.getState().toggleCut()}
              className={ITEM}
              data-testid="cut-toggle-menu"
            >
              {t("toolbar.cut")}
              <span aria-hidden="true" className="text-xs text-fg-subtle">
                {cutOn ? "✓" : ""}
              </span>
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem
              checked={explodeOn}
              onCheckedChange={() => useToolsStore.getState().toggleExplode()}
              className={ITEM}
              data-testid="explode-toggle-menu"
            >
              {t("toolbar.explode")}
              <span aria-hidden="true" className="text-xs text-fg-subtle">
                {explodeOn ? "✓" : ""}
              </span>
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem
              checked={labels}
              onCheckedChange={(v) => useLabelsStore.getState().setEnabled(v === true)}
              className={ITEM}
            >
              {t("toolbar.labels")}
              <span aria-hidden="true" className="text-xs text-fg-subtle">
                {labels ? "✓" : ""}
              </span>
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.CheckboxItem
              checked={latin}
              disabled={!labels}
              onCheckedChange={(v) => useLabelsStore.getState().setLatin(v === true)}
              className={ITEM}
            >
              {t("toolbar.latin")}
              <span aria-hidden="true" className="text-xs text-fg-subtle">
                {latin ? "✓" : ""}
              </span>
            </DropdownMenu.CheckboxItem>
            <DropdownMenu.Separator className="my-1 h-px bg-white/8" />
            <DropdownMenu.Label className="px-3 py-1 text-xs text-fg-subtle">
              {t("toolbar.views")}
            </DropdownMenu.Label>
            {views.map((v) => (
              <DropdownMenu.Item
                key={v.id}
                onSelect={() => request({ type: "view", viewId: v.id })}
                className={ITEM}
              >
                {localize(v.label)}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="my-1 h-px bg-white/8" />
            <DropdownMenu.Item
              onSelect={() => useUiStore.getState().setHelpOpen(true)}
              className={ITEM}
            >
              {t("help.open")}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
