import { CircleHelp, PanelLeft, PanelRight } from "lucide-react";
import { SearchBox } from "@/features/search/SearchBox";
import { localize, t } from "@/i18n/t";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { IconButton } from "@/ui/components/IconButton";

export function TopBar() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const infoOpen = useUiStore((s) => s.infoOpen);
  const togglePanel = useUiStore((s) => s.togglePanel);
  const phone = useUiStore((s) => s.layout === "phone");

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/6 bg-linear-to-b from-topbar-top to-topbar-bottom px-3 shadow-bar">
      <IconButton
        label={t("panel.sidebar.toggle")}
        shortcut="["
        pressed={sidebarOpen}
        onClick={() => togglePanel("sidebar")}
      >
        <PanelLeft size={16} />
      </IconButton>
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="size-3 rounded-full bg-accent" />
        <h1 className={phone ? "sr-only" : "text-sm font-semibold tracking-tight text-fg"}>
          {t("app.name")}
        </h1>
      </div>
      {catalog && !phone && (
        <span className="flex items-center gap-2 text-sm text-fg-muted">
          <span aria-hidden="true" className="text-fg-subtle">
            /
          </span>
          {localize(catalog.manifest.displayName)}
          {catalog.manifest.fixture && (
            <span className="rounded-pill border border-warning/50 px-2 py-0.5 text-[11px] font-medium text-warning">
              {t("app.fixtureBadge")}
            </span>
          )}
        </span>
      )}
      <div className={`flex min-w-0 flex-1 justify-center ${phone ? "px-0" : "px-4"}`}>
        {catalog && <SearchBox />}
      </div>
      {!phone && (
        <IconButton
          label={t("help.open")}
          shortcut="?"
          onClick={() => useUiStore.getState().setHelpOpen(true)}
        >
          <CircleHelp size={16} />
        </IconButton>
      )}
      <IconButton
        label={t("panel.info.toggle")}
        shortcut="]"
        pressed={infoOpen}
        onClick={() => togglePanel("info")}
      >
        <PanelRight size={16} />
      </IconButton>
    </header>
  );
}
