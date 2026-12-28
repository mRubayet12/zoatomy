import { test } from "@playwright/test";

/** Measurement only: which structures use the open-mesh fallback in a cut (owner review 8). Env: Q. */
test("open structures in a cut", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?${process.env.Q ?? ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 90_000,
  });
  await page.waitForTimeout(2000);
  const r = await page.evaluate(
    () => (window as unknown as { __zoatomyCut: { open: string[] } }).__zoatomyCut.open,
  );
  console.log(r.join("\n"));
});
