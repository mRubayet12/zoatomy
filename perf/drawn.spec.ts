import { test } from "@playwright/test";

/** Measurement only: which structures are drawn for a query (Q), filtered by GREP (regex). */
test("drawn structures", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?perf=1&${process.env.Q ?? ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 120_000,
  });
  await page.waitForTimeout(2500);
  const ids = await page.evaluate(() =>
    (window as unknown as { __zoatomyDrawn: () => [string, boolean, number][] }).__zoatomyDrawn(),
  );
  const re = new RegExp(process.env.GREP ?? ".");
  const minY = Number(process.env.MINY ?? -1e9);
  const hits = ids.filter(([id, , y]) => re.test(id) && (y as unknown as number) >= minY);
  console.log(
    `drawn ${ids.length}, matching ${hits.length}\n${hits.map(([id, p, y]) => `${p ? "P" : "-"} ${id} ${y.toFixed(3)}`).join("\n")}`,
  );
});
