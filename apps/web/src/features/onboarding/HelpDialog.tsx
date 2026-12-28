import { Dialog, Tabs } from "radix-ui";
import { X } from "lucide-react";
import { localize, t } from "@/i18n/t";
import { useSpeciesStore } from "@/state/speciesStore";
import { useState } from "react";
import { useUiStore } from "@/state/uiStore";

/** Keyboard and gesture reference (CLAUDE.md §3.6), opened with "?" or the top bar button. */
export function HelpDialog() {
  const open = useUiStore((s) => s.helpOpen);
  // Touch gestures on phones and tablets, or any device whose main pointer is touch (owner review
  // 10); the mouse rows only where there is a mouse or trackpad.
  const layout = useUiStore((s) => s.layout);
  const coarse =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
  const touch = layout !== "desktop" || coarse;
  const showMouse = layout === "desktop" || !coarse;
  const setOpen = useUiStore((s) => s.setHelpOpen);
  // Controls first; "About" is a tab at the top so the notice is found without scrolling past the
  // shortcuts (owner review 12).
  const [tab, setTab] = useState<"controls" | "about">("controls");
  const openAttributions = () => {
    setOpen(false);
    useUiStore.getState().setAttributionsOpen(true);
  };
  // Select the stable reference; a `?? []` inside the selector would loop (new array each call).
  const views = useSpeciesStore((s) => s.catalog?.manifest.views);
  const variants = useSpeciesStore((s) => s.catalog?.manifest.variants);
  const variant = variants?.find((v) => v.default) ?? variants?.[0];
  const viewKeys = (views ?? [])
    .filter((v) => v.shortcut)
    .map((v) => `${v.shortcut} ${localize(v.label)}`)
    .join(" · ");

  const mouse: [string, string][] = [
    [t("help.rotate"), t("help.rotateHow")],
    [t("help.pan"), t("help.panHow")],
    [t("help.zoom"), t("help.zoomHow")],
    [t("help.select"), t("help.selectHow")],
    [t("help.focus"), t("help.focusHow")],
    [t("help.multi"), t("help.multiHow")],
    [t("help.parent"), t("help.parentHow")],
  ];
  const touchRows: [string, string][] = [
    [t("help.rotate"), t("help.touch.rotate")],
    [t("help.pan"), t("help.touch.pan")],
    [t("help.zoom"), t("help.touch.zoom")],
    [t("help.select"), t("help.touch.select")],
    [t("help.focus"), t("help.touch.focus")],
    [t("help.clear"), t("help.touch.clear")],
    [t("help.more"), t("help.touch.more")],
  ];
  const keys: [string, string][] = [
    ["/  ·  Ctrl/⌘ K", t("help.keys.search")],
    ["1–6", `${t("help.keys.views")}: ${viewKeys}`],
    ["R  ·  Home", t("help.keys.reset")],
    ["F", t("help.keys.focus")],
    ["Esc", t("help.keys.clear")],
    ["H", t("help.keys.hide")],
    ["Shift H", t("help.keys.showAll")],
    ["I", t("help.keys.isolate")],
    ["X", t("help.keys.xray")],
    ["L", t("help.keys.labels")],
    ["C", t("help.keys.cut")],
    ["E", t("help.keys.explode")],
    ["Alt ←  ·  Alt →", t("help.keys.history")],
    ["[  ·  ]", t("help.keys.panels")],
    ["← → ↑ ↓  ·  + −", t("help.keys.camera")],
    ["↑ ↓  ·  ← →  ·  Enter  ·  V", t("help.keys.tree")],
    ["?", t("help.keys.help")],
  ];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-[enter_160ms_ease-out_both] bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-panel p-6 glass-strong animate-pop data-[state=closed]:animate-none">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold text-fg">
              {t("help.title")}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("help.close")}
              className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg"
            >
              <X size={16} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{t("help.open")}</Dialog.Description>
          <Tabs.Root
            value={tab}
            onValueChange={(v) => setTab(v === "about" ? "about" : "controls")}
          >
            <Tabs.List
              aria-label={t("help.title")}
              className="mb-4 flex gap-1 border-b border-border pb-2"
              data-testid="help-tabs"
            >
              <Tabs.Trigger
                value="controls"
                className="rounded-control px-3 py-1.5 text-sm text-fg-muted hover:text-fg data-[state=active]:bg-surface-3 data-[state=active]:text-fg focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("help.tab.controls")}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="about"
                className="rounded-control px-3 py-1.5 text-sm text-fg-muted hover:text-fg data-[state=active]:bg-surface-3 data-[state=active]:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                data-testid="help-tab-about"
              >
                {t("help.tab.about")}
              </Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="controls">
              {touch && (
                <>
                  <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                    {t("help.touch")}
                  </h3>
                  <dl
                    className="mb-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm"
                    data-testid="help-touch"
                  >
                    {touchRows.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-fg">{k}</dt>
                        <dd className="text-fg-muted">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              {showMouse && (
                <>
                  <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                    {t("help.mouse")}
                  </h3>
                  <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
                    {mouse.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-fg">{k}</dt>
                        <dd className="text-fg-muted">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {t("help.keyboard")}
              </h3>
              <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
                {keys.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>
                      <kbd className="rounded border border-border-strong px-1.5 font-sans text-xs whitespace-nowrap text-fg">
                        {k}
                      </kbd>
                    </dt>
                    <dd className="text-fg-muted">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-fg-subtle">{t("help.multiSystem")}</p>
            </Tabs.Content>
            <Tabs.Content value="about">
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {t("help.about")}
              </h3>
              <p className="text-sm text-fg-muted" data-testid="about-notice">
                {t("help.aboutNotice")}
              </p>
              {variant?.description ? (
                <>
                  <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                    {t("help.model")}
                  </h3>
                  <p className="text-sm text-fg-muted" data-testid="help-model">
                    {localize(variant.description)}
                  </p>
                </>
              ) : null}
              <button
                type="button"
                onClick={openAttributions}
                className="mt-5 text-sm text-accent underline-offset-2 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-accent"
                data-testid="help-attributions"
              >
                {t("help.attributions")}
              </button>
            </Tabs.Content>
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
