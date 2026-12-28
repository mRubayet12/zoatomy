import { test } from "@playwright/test";

/** Measurement only: label ranking, candidates and placement for a view (owner review 8). Env: Q, PHONE. */
test("label debug", async ({ page }) => {
  test.setTimeout(120_000);
  if (process.env.PHONE) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  page.on("pageerror", (e) => console.log("PAGEERROR", e.stack));
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text()));
  await page.goto(`/?perf=1&${process.env.Q ?? "lb=1"}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForTimeout(4000);
  console.log(
    JSON.stringify(
      await page.evaluate(
        () => (window as unknown as { __zoatomyLabels: unknown }).__zoatomyLabels,
      ),
      null,
      1,
    ),
  );
});
