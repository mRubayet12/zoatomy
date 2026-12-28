import { test, type Page } from "@playwright/test";

/**
 * Close-ups for the owner's digestive review (2026-12-24): the stomach from the front without the
 * liver, and each cut (descending/sigmoid colon, ascending colon/caecum, jejunum/ileum). Camera
 * poses come from the URL (`cam=` position,target in meters), aimed at the measured cut centres.
 * Output: .cache/perf/review/cut-*.png.
 */
async function shot(page: Page, name: string, query: string, hide?: string) {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  // `hide` is loaded as the selection and hidden with H (FR-SEL-09), which leaves the camera alone.
  await page.goto(`/?${query}${hide ? `&sel=${hide}` : ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"));
  await page.locator("canvas").focus();
  if (hide) await page.keyboard.press("h");
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1500);
  await page.locator("canvas").screenshot({ path: `.cache/perf/review/cut-${name}.png` });
}

test("stomach from the front, liver hidden", async ({ page }) => {
  test.setTimeout(120_000);
  await shot(
    page,
    "stomach-front",
    "sys=digestive&cam=0.038,1.166,0.42,0.038,1.166,0.036",
    "hs.liver",
  );
});

test("descending and sigmoid colon cut", async ({ page }) => {
  test.setTimeout(120_000);
  await shot(
    page,
    "descending-sigmoid",
    "sys=digestive&cam=0.12,0.95,0.13,0.056,0.926,0.005",
    "hs.group.small-intestine",
  );
});

test("ascending colon and caecum cut", async ({ page }) => {
  test.setTimeout(120_000);
  await shot(
    page,
    "ascending-caecum",
    "sys=digestive&cam=-0.16,0.99,0.13,-0.088,0.965,0.015",
    "hs.group.small-intestine",
  );
});

test("jejunum and ileum cut", async ({ page }) => {
  test.setTimeout(120_000);
  await shot(
    page,
    "jejunum-ileum",
    "sys=digestive&cam=-0.05,1.06,0.17,-0.0434,1.0353,0.0651",
    "hs.group.large-intestine",
  );
});
