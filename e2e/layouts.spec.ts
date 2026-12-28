import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Tablet and phone layouts (CLAUDE.md §3.2), on the fixture species. */
async function open(page: Page, query = "") {
  await page.addInitScript(() =>
    localStorage.setItem(
      "zoatomy.settings.v1",
      JSON.stringify({ qualityOverride: null, onboardingDismissed: true }),
    ),
  );
  await page.goto(`/?sp=fixture-species${query}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 20_000 });
  // The first view is framed and nothing moves (owner review 12: act on a clear state).
  await expect(page.locator("main[data-settled='true']")).toBeVisible();
}

test.describe("tablet (1024 × 768)", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("panels are overlays, start closed, and only one is open at a time", async ({ page }) => {
    await open(page);
    await expect(page.locator("[data-layout='tablet']")).toBeVisible();
    const sidebar = page.getByTestId("sidebar");
    const info = page.getByTestId("info-panel");
    await expect(sidebar).toHaveAttribute("aria-hidden", "true");
    await expect(info).toHaveAttribute("aria-hidden", "true");
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(sidebar).toHaveAttribute("aria-hidden", "false");
    await page.getByRole("button", { name: "Toggle information panel" }).click();
    await expect(info).toHaveAttribute("aria-hidden", "false");
    await expect(sidebar).toHaveAttribute("aria-hidden", "true");
    // The canvas keeps the full width under the overlays.
    const canvas = await page.locator("canvas").boundingBox();
    expect(canvas!.width).toBeGreaterThan(1000);
    await info.getByRole("button", { name: "Close panel" }).click();
    await expect(info).toHaveAttribute("aria-hidden", "true");
  });
});

test.describe("phone (390 × 844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("selection opens the bottom sheet; the handle steps peek → half → full", async ({
    page,
  }) => {
    await open(page, "&sel=fx.frame.core");
    const info = page.getByTestId("info-panel");
    await expect(info).toHaveAttribute("aria-hidden", "false");
    await expect(info).toHaveAttribute("data-sheet", "peek");
    await expect(page.getByTestId("info-title")).toBeVisible();
    const handle = page.getByTestId("sheet-handle");
    await handle.click();
    await expect(info).toHaveAttribute("data-sheet", "half");
    await handle.focus();
    await page.keyboard.press("Enter");
    await expect(info).toHaveAttribute("data-sheet", "full");
  });

  test("the drawer opens over a scrim; the condensed toolbar has a More menu", async ({
    page,
    browserName,
  }) => {
    // Playwright can't emulate a phone in Firefox (no isMobile); Chromium and WebKit cover it.
    test.skip(browserName === "firefox", "No mobile emulation in Playwright's Firefox.");
    await open(page);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    const sidebar = page.getByTestId("sidebar");
    await expect(sidebar).toHaveAttribute("aria-hidden", "false");
    await expect(page.getByTestId("system-list")).toBeVisible();
    await sidebar.getByRole("button", { name: "Close panel" }).click();
    await expect(sidebar).toHaveAttribute("aria-hidden", "true");
    // No view cube on phones; views live in the More menu.
    await expect(page.getByRole("group", { name: "Orientation cube" })).toHaveCount(0);
    await page.getByRole("button", { name: "More tools" }).click();
    await expect(page.getByRole("menuitemcheckbox", { name: /X-ray/ })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("no serious accessibility violations on a phone", async ({ page }) => {
    await open(page, "&sel=fx.frame.core");
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact ?? ""),
    );
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test("desktop keeps the orientation cube (control for the phone check)", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("group", { name: "Orientation cube" })).toHaveCount(1);
});
