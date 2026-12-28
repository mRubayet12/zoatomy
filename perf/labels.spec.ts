import { test, type Page } from "@playwright/test";

/** Labels for the owner's review (ADR 0034): desktop and phone, full body and zoomed in. */
async function open(page: Page, query: string) {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
}
async function settle(page: Page) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1500);
  await page.getByTestId("label").first().waitFor({ timeout: 10_000 });
  await page.waitForTimeout(400);
}

test("labels: desktop full body, zoomed, Latin; phone full body and zoomed", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "lb=1");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-desktop-body.png" });
  await open(page, "lb=1&la=1");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-desktop-body-latin.png" });
  await open(page, "lb=1&sel=hs.group.cranium");
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1400);
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-desktop-zoomed-cranium.png" });
  await page.keyboard.press("Shift+L");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-desktop-zoomed-latin.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "lb=1");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-phone-body.png" });
  await open(page, "lb=1&la=1");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-phone-body-latin.png" });
  // Knees and lower legs, closer in: more, smaller structures get labels.
  await open(page, "lb=1&cam=0,0.45,0.75,0,0.45,0");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-phone-zoomed.png" });
  await open(page, "lb=1&la=1&cam=0,0.45,0.75,0,0.45,0");
  await settle(page);
  await page.screenshot({ path: ".cache/perf/review/labels-phone-zoomed-latin.png" });
});
