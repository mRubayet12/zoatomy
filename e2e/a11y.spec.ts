import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Accessibility checks on the human atlas (owner review 10; WCAG 2.2 AA, CLAUDE.md §3.7): axe in
 * the states people use, and a keyboard-only walk through the main tasks. The canvas itself is
 * explored through the tree, search and info panel, which these cover.
 */
async function open(page: Page, query = "") {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/${query}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await settled(page);
}

/**
 * Until nothing on screen moves: camera, exploded-view parts, label layout (the app's own
 * `data-settled`, owner review 12). Labels move with the parts, so axe checks them only then.
 */
async function settled(page: Page) {
  await expect(page.locator("main[data-settled='true']")).toBeVisible({ timeout: 30_000 });
}

async function serious(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join("; ")})`,
    );
}

/** The human atlas: built locally (needs Blender and the pinned models), not in CI. */
async function skipWithoutHuman(request: APIRequestContext) {
  const res = await request.get("/generated/species-index.json");
  const index = res.ok() ? ((await res.json()) as { species: { id: string }[] }) : { species: [] };
  test.skip(
    !index.species.some((s) => s.id === "homo-sapiens"),
    "Human content not built (needs `pnpm assets:import`); the fixture checks below run instead.",
  );
}

test.describe("axe: no serious or critical violations (owner review 10)", () => {
  test.beforeEach(async ({ request }) => skipWithoutHuman(request));
  test.setTimeout(120_000);

  test("info panel with relations and a description", async ({ page }) => {
    await open(page, "?sys=skeletal,muscular,nervous&sel=hs.nerve.femoral.l");
    await expect(page.getByTestId("description-credit")).toBeVisible({ timeout: 30_000 });
    expect(await serious(page)).toEqual([]);
  });

  test("help and attributions dialogs", async ({ page }) => {
    await open(page);
    await page.locator("body").press("?");
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await serious(page)).toEqual([]);
    await page.getByRole("tab", { name: "About" }).click();
    expect(await serious(page)).toEqual([]);
    await page.getByTestId("help-attributions").click();
    await expect(page.getByTestId("attributions")).toBeVisible();
    await expect(page.getByTestId("attribution-asset").first()).toBeVisible({ timeout: 30_000 });
    expect(await serious(page)).toEqual([]);
  });

  test("cross-section and exploded-view panels, labels, search results", async ({ page }) => {
    await open(page, "?lb=1");
    await page.locator("canvas").focus();
    await page.keyboard.press("c");
    await expect(page.getByTestId("cut-panel")).toBeVisible();
    expect(await serious(page)).toEqual([]);
    await page.keyboard.press("e");
    await expect(page.getByTestId("explode-amount")).toBeVisible();
    // Labels move with the parts; check once they have settled.
    await settled(page);
    expect(await serious(page)).toEqual([]);
    await page.getByRole("combobox").fill("femur");
    await expect(page.getByRole("option").first()).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });

  test("phone: sheet with a description, drawer, help with touch gestures", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "?sel=hs.bone.femur.l");
    await expect(page.getByTestId("info-title")).toHaveText("Femur (left)");
    expect(await serious(page)).toEqual([]);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(page.getByTestId("system-list")).toBeVisible();
    expect(await serious(page)).toEqual([]);
    await page.getByTestId("sidebar").getByRole("button", { name: "Close panel" }).click();
    await page.locator("body").press("?");
    await expect(page.getByTestId("help-touch")).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });
});

test("keyboard only: search, select, focus, tree, info panel actions, help (owner review 10)", async ({
  page,
  browserName,
  request,
}) => {
  test.setTimeout(120_000);
  await skipWithoutHuman(request);
  await open(page, "?perf=1");
  // Search from anywhere with "/", choose with Enter.
  await page.locator("body").press("/");
  await expect(page.getByRole("combobox")).toBeFocused();
  await page.keyboard.type("patella");
  await expect(page.getByRole("option").first()).toContainText("Patella");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("info-title")).toHaveText(/Patella/);
  // Tab reaches the info panel's actions, and each shows a visible focus ring.
  const isolate = page.getByTestId("info-panel").getByRole("button", { name: "Isolate" });
  let reached = false;
  // Safari (WebKit) moves to buttons with Option+Tab by default; Tab alone visits form fields.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  for (let i = 0; i < 60 && !reached; i++) {
    await page.keyboard.press(tab);
    reached = await isolate.evaluate((el) => el === document.activeElement);
  }
  expect(reached, "Tab reaches the Isolate button").toBe(true);
  const ring = await isolate.evaluate((el) => {
    const s = getComputedStyle(el);
    return s.outlineStyle !== "none" || s.boxShadow !== "none";
  });
  expect(ring, "focused button shows a focus ring").toBe(true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/iso=1/, { timeout: 15_000 });
  // Escape clears the selection, then exits isolation: one press each, even while the focused
  // button's tooltip is open (it closes too). Checked on the app's state, not the lagging URL.
  const state = () =>
    page.evaluate(() =>
      (
        window as unknown as { __zoatomyState: () => { selected: string[]; isolated: boolean } }
      ).__zoatomyState(),
    );
  await page.keyboard.press("Escape");
  await expect.poll(state).toEqual({ selected: [], isolated: true });
  await page.keyboard.press("Escape");
  await expect.poll(state).toEqual({ selected: [], isolated: false });
  // The tree: focus it, move with arrows, open a node, select with Enter.
  const tree = page.getByRole("tree");
  await tree.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("info-title")).toBeVisible();
  // Help opens with "?" and closes with Escape, returning focus.
  await page.locator("body").press("?");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

/**
 * The same checks on the fixture species, which CI builds (owner review 11: the human checks
 * above can't run there). Not anatomy; the controls and dialogs are the same.
 */
test.describe("fixture species: axe and keyboard (runs in CI)", () => {
  // One state per test (owner review 12): together they ran past the 30 s test limit on CI.
  test("axe: info panel with a description", async ({ page }) => {
    await open(page, "?sp=fixture-species&sel=fx.signal.node");
    await expect(page.getByTestId("info-title")).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });

  test("axe: help and attributions dialogs", async ({ page }) => {
    await open(page, "?sp=fixture-species");
    await page.locator("body").press("?");
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await serious(page)).toEqual([]);
    await page.getByRole("tab", { name: "About" }).click();
    expect(await serious(page)).toEqual([]);
    await page.getByTestId("help-attributions").click();
    await expect(page.getByTestId("attributions")).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });

  test("axe: cross-section panel", async ({ page }) => {
    await open(page, "?sp=fixture-species");
    await page.locator("canvas").focus();
    await page.keyboard.press("c");
    await expect(page.getByTestId("cut-panel")).toBeVisible();
    await settled(page);
    expect(await serious(page)).toEqual([]);
  });

  test("axe: exploded-view panel", async ({ page }) => {
    await open(page, "?sp=fixture-species");
    await page.locator("canvas").focus();
    await page.keyboard.press("e");
    await expect(page.getByTestId("explode-amount")).toBeVisible();
    await settled(page);
    expect(await serious(page)).toEqual([]);
  });

  test("axe: search results", async ({ page }) => {
    await open(page, "?sp=fixture-species");
    await page.getByRole("combobox").fill("leg");
    await expect(page.getByRole("option").first()).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });

  test("keyboard only: search, isolate and Escape, tree, help", async ({ page, browserName }) => {
    await open(page, "?sp=fixture-species&perf=1");
    await page.locator("body").press("/");
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.keyboard.type("core");
    await expect(page.getByRole("option").first()).toContainText("Core");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("info-title")).toHaveText("Core block");
    const isolate = page.getByTestId("info-panel").getByRole("button", { name: "Isolate" });
    const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
    let reached = false;
    for (let i = 0; i < 60 && !reached; i++) {
      await page.keyboard.press(tab);
      reached = await isolate.evaluate((el) => el === document.activeElement);
    }
    expect(reached, "Tab reaches the Isolate button").toBe(true);
    await page.keyboard.press("Enter");
    const state = () =>
      page.evaluate(() =>
        (
          window as unknown as { __zoatomyState: () => { selected: string[]; isolated: boolean } }
        ).__zoatomyState(),
      );
    await expect.poll(state).toEqual({ selected: ["fx.frame.core"], isolated: true });
    // One Escape each, even while the focused button's tooltip is open.
    await page.keyboard.press("Escape");
    await expect.poll(state).toEqual({ selected: [], isolated: true });
    await page.keyboard.press("Escape");
    await expect.poll(state).toEqual({ selected: [], isolated: false });
    const tree = page.getByRole("tree");
    await tree.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("info-title")).toBeVisible();
    await page.locator("body").press("?");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
