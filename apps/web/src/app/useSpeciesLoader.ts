import { useEffect } from "react";
import { chooseSpecies, loadSpecies, loadSpeciesIndex } from "@/data/speciesRepository";
import { t } from "@/i18n/t";
import { log } from "@/lib/log";
import { parseUrlState } from "@/lib/urlState";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { decodeCut } from "@/lib/cut";
import { useLabelsStore } from "@/state/labelsStore";
import { useToolsStore } from "@/state/toolsStore";
import { defaultNodeOverrides, useVisibilityStore } from "@/state/visibilityStore";

/** Loads the species index and the requested species, then applies the URL's view state. */
export function useSpeciesLoader(attempt: number) {
  useEffect(() => {
    let cancelled = false;
    const { setLoading, setLoaded, setError } = useSpeciesStore.getState();
    setLoading();
    (async () => {
      const url = parseUrlState(window.location.search);
      const index = await loadSpeciesIndex();
      const entry = chooseSpecies(index, url.speciesId);
      if (!entry) throw new Error(t("app.noSpecies"));
      const { catalog, descriptions } = await loadSpecies(entry);
      if (cancelled) return;

      // Apply deep-link state before the first render of the species (FR-EXP-10).
      const systemIds = catalog.manifest.systems.map((s) => s.id as string);
      const fromUrl = url.systems?.filter((s) => systemIds.includes(s.id));
      useVisibilityStore
        .getState()
        .initSystems(
          systemIds,
          fromUrl
            ? Object.fromEntries(fromUrl.map((s) => [s.id, { visible: true, opacity: s.opacity }]))
            : undefined,
          Object.fromEntries(
            catalog.manifest.systems.map((s) => [s.id as string, s.defaultVisible ?? true]),
          ),
          defaultNodeOverrides(catalog.manifest.systems),
        );
      const known = new Set(catalog.structures.map((s) => s.id as string));
      const selected = url.selected.filter((id) => known.has(id));
      useSelectionStore.getState().select(selected);
      const unknown =
        url.selected.length -
        selected.length +
        ((url.systems?.length ?? 0) - (fromUrl?.length ?? 0));
      if (unknown > 0) useUiStore.getState().showNotice(t("notice.unknownIds"));

      useCameraStore.getState().setInitialPose(url.camera ?? null);
      useToolsStore.getState().setXray(url.xray === true);
      const cut = decodeCut(url.cut);
      if (cut) useToolsStore.getState().setCut(cut);
      else if (url.explode) {
        useToolsStore.getState().setExplode(url.explode);
        useToolsStore.getState().setExplodePanel(true);
      }
      useLabelsStore.getState().setLatin(url.latin === true);
      useLabelsStore.getState().setEnabled(url.labels === true);
      setLoaded({ index, catalog, descriptions });
      if (url.isolate && selected.length) {
        const leaves = selected.flatMap((id) =>
          catalog.structures.find((s) => s.id === id)?.meshStatus === "present" ? [id] : [],
        );
        if (leaves.length) useVisibilityStore.getState().isolate(leaves);
      }
    })().catch((err: unknown) => {
      if (cancelled) return;
      log.error("Failed to load species", err);
      setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);
}
