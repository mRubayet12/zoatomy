import { test } from "@playwright/test";

/** Measurement only: screenshots of a view with each listed structure hidden in turn (owner review 8). Env: Q, IDS, OUT. */
test("hide and shoot", async ({ page }) => {
  test.setTimeout(400_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  for (const id of ["", ...(process.env.IDS ?? "").split(",").filter(Boolean)]) {
    await page.goto(`/?${process.env.Q ?? ""}${id ? `&sel=${id}` : ""}`);
    await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
    await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
      timeout: 90_000,
    });
    await page.locator("canvas").focus();
    if (id) await page.keyboard.press("h");
    await page.keyboard.press("Escape");
    await page.mouse.move(2, 2);
    await page.waitForTimeout(2500);
    await page
      .locator("canvas")
      .screenshot({ path: `${process.env.OUT ?? ".cache/perf/r8"}/hide-${id || "base"}.png` });
  }
});
