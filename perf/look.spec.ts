import { test } from "@playwright/test";

/** Screenshots for the owner's look-and-feel review (real GPU). Saved to .cache/perf/. */
test("look: selection outline, search, view cube", async ({ page }) => {
  await page.goto("/?sel=hs.bone.femur.l");
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.getByRole("button", { name: "Got it" }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: ".cache/perf/look-selected.png" });
  await page.keyboard.press("f");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: ".cache/perf/look-focused.png" });
  await page.keyboard.press("/");
  await page.keyboard.type("tibia");
  await page.waitForTimeout(600);
  await page.screenshot({ path: ".cache/perf/look-search.png" });
});
