import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Phase 0 user flows on the fixture species (CLAUDE.md §9 exit criteria, §10.4 multi-species guard):
 * loads, renders, is clickable, shows its tree, deep links restore state.
 */

const errors: string[] = [];

/**
 * Console messages that are known and not ours:
 * - SwiftShader (software WebGL in headless CI browsers) performance notes.
 * - three.js r183+ deprecates THREE.Clock, which @react-three/fiber 9.8.2 still creates.
 *   Tracked upstream; remove this entry when R3F switches to THREE.Timer.
 */
const ALLOWED = [
  /GL Driver Message/,
  /THREE\.Clock: This module has been deprecated/,
  // Firefox's own WebGL performance notes (texture data initialised on first use; three.js's
  // environment map), not errors (owner review 10).
  /WebGL warning: .* is incurring lazy initialization/,
  /After reporting \d+, no further warnings will be reported for this WebGL context/,
  // Firefox has no WEBGL_multi_draw; three.js says so and draws batched meshes one by one.
  /THREE\.WebGLRenderer: WEBGL_multi_draw extension not supported/,
];

async function open(page: Page, query = "") {
  errors.length = 0;
  page.on("console", (m) => {
    if (
      (m.type() === "error" || m.type() === "warning") &&
      !ALLOWED.some((r) => r.test(m.text()))
    ) {
      errors.push(`${m.type()}: ${m.text()}`);
    }
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  // These flows run on the fixture species (§10.4); human content is tested separately.
  const q = new URLSearchParams(query.replace(/^\?/, ""));
  if (!q.has("sp")) q.set("sp", "fixture-species");
  await page.goto(`/?${q.toString().replace(/%2C/g, ",")}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 20_000 });
  // The first view is framed and nothing moves (owner review 12: act on a clear state).
  await expect(page.locator("main[data-settled='true']")).toBeVisible();
}

async function canvasBox(page: Page) {
  const box = await page.locator("canvas").boundingBox();
  if (!box) throw new Error("No canvas");
  return box;
}

test("loads the fixture species with its own systems, tree and views", async ({ page }) => {
  await open(page);
  await expect(page).toHaveTitle(/^Zoatomy/);
  await expect(page.getByText("Fixture species (test only)")).toBeVisible();

  const systems = page.getByTestId("system-list");
  await expect(systems.getByRole("checkbox")).toHaveCount(3);
  await expect(systems).toContainText("Frame system");
  await expect(systems).toContainText("Signal system");
  await expect(page.getByRole("tree")).toContainText("Core block");

  // Views come from the species manifest, not from human defaults.
  await page.getByRole("button", { name: "Predefined views" }).click();
  await expect(page.getByRole("menuitem", { name: /Dorsal/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Cranial/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Anterior/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  expect(errors).toEqual([]);
});

test("clicking a structure in 3D selects it; clicking empty space clears", async ({ page }) => {
  await open(page);
  const box = await canvasBox(page);
  // Slightly above the center of the default (left lateral) view hits the core block.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 30);
  await expect(page.getByTestId("info-title")).toHaveText("Core block");
  // D-09 (revised in owner review 11): a plain line instead of a "Draft" badge.
  await expect(page.getByTestId("draft-badge")).toHaveCount(0);
  await expect(page.getByTestId("review-notice")).toContainText("not medical advice");
  await expect(page).toHaveURL(/sel=fx\.frame\.core/);
  await expect(page.getByRole("treeitem", { name: /Core block/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.mouse.click(box.x + 20, box.y + 20);
  await expect(page.getByText("Nothing selected")).toBeVisible();
  expect(errors).toEqual([]);
});

test("dragging rotates the camera and does not change the selection", async ({ page }) => {
  await open(page, "?sel=fx.frame.core");
  const box = await canvasBox(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 100, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 100, cy, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId("info-title")).toHaveText("Core block");
});

test("selecting in the tree updates the info panel and the URL", async ({ page }) => {
  await open(page);
  await page
    .getByRole("treeitem", { name: /Leg post/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Leg post");
  await expect(page.locator("[lang='la']")).toHaveText(/Columna fixturae$/);
  await expect(page).toHaveURL(/sel=fx\.frame\.leg(&|$)/);
});

test("a deep link restores selection and system visibility", async ({ page }) => {
  await open(page, "?v=1&sp=fixture-species&sel=fx.signal.node&sys=fx-frame,fx-signal");
  await expect(page.getByTestId("info-title")).toHaveText("Signal node");
  await expect(page.getByText("placeholder text for the fixture species")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Shell system" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Frame system" })).toBeChecked();
});

test("unknown IDs in a link are skipped with a notice", async ({ page }) => {
  await open(page, "?sel=fx.no-such-thing");
  await expect(page.getByRole("status")).toContainText("no longer exist");
  await expect(page.getByText("Nothing selected")).toBeVisible();
});

test("toggling a system keeps the selection and flags it as hidden", async ({ page }) => {
  await open(page, "?sel=fx.shell.dome");
  await page.getByRole("checkbox", { name: "Shell system" }).uncheck({ force: true });
  await expect(page.getByTestId("info-title")).toHaveText("Dome shell");
  await expect(page.getByText("This structure is hidden.")).toBeVisible();
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page.getByText("This structure is hidden.")).toHaveCount(0);
});

test("keyboard: Escape clears the selection and panel shortcuts toggle panels", async ({
  page,
}) => {
  await open(page, "?sel=fx.frame.core");
  await page.locator("body").press("Escape");
  await expect(page.getByText("Nothing selected")).toBeVisible();
  await page.locator("body").press("]");
  await expect(page.getByTestId("info-panel")).toBeHidden();
  await page.locator("body").press("]");
  await expect(page.getByTestId("info-panel")).toBeVisible();
});

test("has no serious or critical accessibility violations", async ({ page }) => {
  await open(page, "?sel=fx.frame.leg.l");
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});

test("info panel actions: isolate and exit, show in tree (FR-INFO-04, FR-SEL-08, FR-SEL-10)", async ({
  page,
}) => {
  await open(page, "?sel=fx.frame.core");
  const info = page.getByTestId("info-panel");
  await info.getByRole("button", { name: "Isolate" }).click();
  await expect(page).toHaveURL(/iso=1/);
  await info.getByRole("button", { name: "Exit isolation" }).click();
  await expect(page).not.toHaveURL(/iso=1/);
  // Show in tree reopens a closed sidebar and focuses the tree on the selection.
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.getByTestId("sidebar")).toHaveAttribute("aria-hidden", "true");
  await info.getByRole("button", { name: "Show in tree" }).click();
  await expect(page.getByTestId("sidebar")).toHaveAttribute("aria-hidden", "false");
  await expect(page.getByTestId("structure-tree")).toBeFocused();
  const active = await page.getByTestId("structure-tree").getAttribute("aria-activedescendant");
  expect(active).toBeTruthy();
  await expect(page.locator(`[id="${active}"]`)).toHaveAttribute(
    "data-structure-id",
    "fx.frame.core",
  );
});
