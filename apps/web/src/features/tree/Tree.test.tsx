import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { loadFixtureCatalog } from "@/test/fixtureCatalog";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { SystemList } from "../layers/SystemList";
import { InfoPanel } from "../info-panel/InfoPanel";
import { Tree } from "./Tree";

const catalog = loadFixtureCatalog();

beforeEach(() => {
  useSpeciesStore
    .getState()
    .setLoaded({ index: { schema: 1, species: [] }, catalog, descriptions: null });
  useVisibilityStore.getState().initSystems(catalog.manifest.systems.map((s) => s.id));
  useSelectionStore.getState().clear();
});

const rowNames = () => screen.getAllByRole("treeitem").map((r) => r.textContent?.trim());

describe("Tree (fixture species)", () => {
  it("renders the species' own hierarchy from data, with top level expanded", () => {
    render(<Tree />);
    const names = rowNames();
    expect(names.slice(0, 4)).toEqual(["Frame system", "Core block", "Leg post", "Bridge rod"]);
    expect(names).toContain("Shell system");
    expect(names).toContain("Signal system");
  });

  it("selects on click", async () => {
    render(<Tree />);
    await userEvent.click(screen.getByText("Core block"));
    expect(useSelectionStore.getState().selectedIds).toEqual(["fx.frame.core"]);
  });

  it("supports keyboard navigation, expand and select", async () => {
    render(<Tree />);
    const tree = screen.getByRole("tree");
    tree.focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowRight}");
    expect(rowNames()).toContain("Leg post (left)");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(useSelectionStore.getState().selectedIds).toEqual(["fx.frame.leg.l"]);
    await userEvent.keyboard("{ArrowLeft}");
    expect(tree.getAttribute("aria-activedescendant")).toContain("fx_frame_leg");
  });

  it("toggles visibility of a group and its leaves", async () => {
    render(<Tree />);
    await userEvent.click(screen.getByRole("button", { name: "Hide Leg post" }));
    expect(useVisibilityStore.getState().overrides["fx.frame.leg"]).toEqual({ visible: false });
    expect(screen.getByRole("button", { name: "Show Leg post" })).toBeInTheDocument();
  });

  it("toggling a system root toggles the system", async () => {
    render(<Tree />);
    await userEvent.click(screen.getByRole("button", { name: "Hide Shell system" }));
    expect(useVisibilityStore.getState().systems["fx-shell"]?.visible).toBe(false);
  });

  it("reveals the selection by expanding its ancestors (FR-SEL-04)", () => {
    render(<Tree />);
    expect(rowNames()).not.toContain("Leg post (right)");
    useSelectionStore.getState().select(["fx.frame.leg.r"]);
    return screen.findByText("Leg post (right)");
  });
});

describe("multi-species guard (CLAUDE.md §10.4)", () => {
  it("shows the fixture species' systems, not human ones", () => {
    render(<SystemList />);
    const list = within(screen.getByTestId("system-list"));
    expect(list.getAllByRole("checkbox")).toHaveLength(3);
    expect(list.getByText("Frame system")).toBeInTheDocument();
    expect(screen.queryByText(/skeletal|muscular/i)).toBeNull();
  });
});

describe("InfoPanel", () => {
  it("shows names, breadcrumb, systems, laterality and a placeholder for missing descriptions", () => {
    useSelectionStore.getState().select(["fx.frame.leg.l"]);
    render(<InfoPanel />);
    expect(screen.getByTestId("info-title")).toHaveTextContent("Leg post (left)");
    expect(screen.getByText("Columna fixturae sinistra")).toBeInTheDocument();
    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByText("Frame system")).toBeInTheDocument();
    expect(crumbs.getByText("Leg post")).toBeInTheDocument();
    expect(screen.getByText("Left")).toBeInTheDocument();
    expect(screen.getByText("No description yet")).toBeInTheDocument();
  });

  it("lists all systems of a multi-system structure", () => {
    useSelectionStore.getState().select(["fx.shared.bridge"]);
    render(<InfoPanel />);
    expect(screen.getByText("Frame system, Signal system")).toBeInTheDocument();
  });

  it("shows a hidden indicator with a show action (FR-SEL-07)", async () => {
    useVisibilityStore.getState().setSystemVisible("fx-shell", false);
    useSelectionStore.getState().select(["fx.shell.dome"]);
    render(<InfoPanel />);
    expect(screen.getByText("This structure is hidden.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(useVisibilityStore.getState().overrides["fx.shell.dome"]?.visible).toBe(true);
  });

  it("says when a structure has no mesh yet", () => {
    useSelectionStore.getState().select(["fx.signal.trunk"]);
    render(<InfoPanel />);
    expect(screen.getByText("No 3D model for this structure yet.")).toBeInTheDocument();
  });
});
