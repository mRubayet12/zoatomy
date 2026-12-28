import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Full §8.2 budget measurement (Phase 3 review). Run with `pnpm perf:budgets`.
 * - Load time to the first interactive 3D view under throttled networks (desktop 50 Mbps,
 *   mobile 10 Mbps), fresh browser context each time (no cache), median of 3.
 * - With all systems loaded: triangles, draw calls, GPU memory estimate, pick latency (10 clicks),
 *   search keystroke-to-results latency (4 queries typed key by key).
 * Frame times come from perf/measure.spec.ts (vsync and uncapped). Results: .cache/perf/budgets.json.
 */

const ALL =
  process.env.PERF_SYSTEMS ??
  "skeletal,muscular,cardiovascular,nervous,integumentary,respiratory,digestive,urinary";
const NETWORKS = {
  desktop: { latency: 20, downloadThroughput: (50e6 / 8) * 0.95, uploadThroughput: 10e6 / 8 },
  mobile: { latency: 60, downloadThroughput: (10e6 / 8) * 0.95, uploadThroughput: 5e6 / 8 },
} as const;
const results: Record<string, unknown> = {};

async function settings(page: Page, quality: string | null) {
  await page.addInitScript(
    (q) =>
      localStorage.setItem(
        "zoatomy.settings.v1",
        JSON.stringify({ qualityOverride: q, onboardingDismissed: true }),
      ),
    quality,
  );
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1]!;

test.afterAll(() => {
  mkdirSync(".cache/perf", { recursive: true });
  writeFileSync(".cache/perf/budgets.json", JSON.stringify(results, null, 2));
});

for (const [name, profile] of [
  ["desktop", { network: "desktop", viewport: { width: 1440, height: 900 }, quality: null }],
  ["phone", { network: "mobile", viewport: { width: 390, height: 844 }, quality: "low" }],
] as const) {
  test(`time to first interactive view, ${name}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const runs: { ms: number; kb: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await settings(page, profile.quality);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        ...NETWORKS[profile.network],
      });
      const t0 = Date.now();
      await page.goto("/");
      await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 120_000 });
      const ms = Date.now() - t0;
      // First anatomy on screen (the first chunk rendered; the view is interactive from then on).
      const firstMs = await page.evaluate(() => window.__zoatomyPerf?.firstFrameAt ?? 0);
      const kb = await page.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .reduce((n, r) => n + ((r as PerformanceResourceTiming).encodedBodySize || 0), 0) /
          1024,
      );
      runs.push({ ms, firstMs: Math.round(firstMs), kb: Math.round(kb) });
      await ctx.close();
    }
    results[`tti-${name}`] = {
      medianMs: median(runs.map((r) => r.ms)),
      medianFirstAnatomyMs: median(runs.map((r) => r.firstMs)),
      runs,
    };
  });
}

test("all systems: scene stats, GPU estimate, pick and search latency", async ({ page }) => {
  test.setTimeout(180_000);
  // PERF_QUALITY measures another tier (default High).
  await settings(page, process.env.PERF_QUALITY ?? "high");
  await page.goto(`/?perf=1&sys=${ALL}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 120_000 });
  const readyAt = await page.evaluate(() => performance.now());
  // BVHs are prebuilt in a worker after loading; picks are measured once that's done.
  await page.waitForFunction(
    () => {
      const b = window.__zoatomyPerf?.bvh;
      return !!b && b.total > 0 && b.built + b.errors >= b.total;
    },
    null,
    { timeout: 120_000 },
  );
  const bvhReadyAt = await page.evaluate(() => window.__zoatomyPerf?.bvhReadyAt ?? 0);
  // Geometry is pre-uploaded in idle time; first selections are measured once that's done.
  await page.waitForFunction(
    () => {
      const p = window.__zoatomyPerf?.preupload;
      return !!p && p.total > 0 && p.done >= p.total && p.finishedAt > 0;
    },
    null,
    { timeout: 120_000 },
  );
  const preupload = await page.evaluate(() => ({ ...window.__zoatomyPerf!.preupload! }));
  await page.waitForTimeout(1000);

  // Picks: 10 clicks across the body (center column of the canvas).
  const box = (await page.locator("canvas").boundingBox())!;
  for (let i = 0; i < 10; i++) {
    const x = box.x + box.width * (0.47 + 0.006 * i);
    const y = box.y + box.height * (0.25 + 0.05 * i);
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
  }
  const picks = await page.evaluate(() => window.__zoatomyPerf?.picks ?? []);
  expect(picks.length).toBeGreaterThan(5);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);

  const stats = await page.evaluate(() => window.__zoatomyPerf?.stats);
  const gpu = await page.evaluate(() => window.__zoatomyPerf?.gpuEstimate?.());

  // Search: per-keystroke latency from keydown to the result list changing.
  await page.evaluate(() => {
    const w = window as unknown as { __keys: number[]; __changes: number[] };
    w.__keys = [];
    w.__changes = [];
    document.addEventListener("keydown", (e) => w.__keys.push(e.timeStamp), true);
    new MutationObserver(() => w.__changes.push(performance.now())).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  const search = page.getByRole("combobox");
  for (const q of ["femur", "biceps", "aorta", "sciatic"]) {
    await search.fill("");
    await search.focus();
    for (const ch of q) {
      await page.keyboard.type(ch);
      await page.waitForTimeout(150);
    }
  }
  const searchMs = await page.evaluate(() => {
    const w = window as unknown as { __keys: number[]; __changes: number[] };
    return w.__keys
      .map((k, i) => {
        const next = w.__keys[i + 1] ?? Infinity;
        const c = w.__changes.find((t) => t > k && t < next);
        return c === undefined ? null : c - k;
      })
      .filter((v): v is number => v !== null);
  });

  results.allSystems = {
    bvhPrebuildMsAfterReady: Math.max(0, Math.round(bvhReadyAt - readyAt)),
    preupload: {
      geometries: preupload.total,
      finishedMsAfterReady: Math.max(0, Math.round(preupload.finishedAt - readyAt)),
    },
    stats,
    gpu,
    pick: {
      n: picks.length,
      handlerP95Ms: Number(p95(picks.map((p) => p.handlerMs)).toFixed(1)),
      raycastP95Ms: Number(p95(picks.map((p) => p.raycastMs)).toFixed(1)),
      frameP95Ms: Number(p95(picks.map((p) => p.frameMs)).toFixed(1)),
      frameMs: picks.map((p) => Number(p.frameMs.toFixed(1))),
      ids: picks.map((p) => p.id),
      handlerMs: picks.map((p) => Number(p.handlerMs.toFixed(1))),
    },
    search: {
      keystrokes: searchMs.length,
      medianMs: Number(median(searchMs).toFixed(1)),
      p95Ms: Number(p95(searchMs).toFixed(1)),
    },
  };
});
