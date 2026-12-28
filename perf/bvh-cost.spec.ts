import { test } from "@playwright/test";

/** Main-thread cost of the picking BVH prebuild: long tasks until it finishes (PERF_EXTRA for switches). */
test("BVH prebuild main-thread cost", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => w.__long.push(e.duration)),
    ).observe({
      type: "longtask",
      buffered: true,
    });
  });
  await page.goto(`/?perf=1${process.env.PERF_EXTRA ?? ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  const ready = await page.evaluate(() => performance.now());
  await page.waitForFunction(() => window.__zoatomyPerf?.bvhReadyAt !== undefined, null, {
    timeout: 120_000,
  });
  const r = await page.evaluate((ready) => {
    const w = window as unknown as { __long: number[] };
    const p = window.__zoatomyPerf!;
    return {
      bvh: (p as unknown as { bvh: unknown }).bvh,
      readyMs: Math.round(ready),
      bvhMs: Math.round(p.bvhReadyAt! - ready),
      long: w.__long.map(Math.round),
    };
  }, ready);
  console.log(`RESULT ${JSON.stringify(r)}`);
});
