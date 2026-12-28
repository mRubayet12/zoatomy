import { writeFileSync, mkdirSync } from "node:fs";
import { test } from "@playwright/test";

type Perf = {
  frames: number[];
  cpuFrames?: number[];
  gpuFrames?: number[];
  stats: Record<string, number | string> | null;
  firstFrameAt: number | null;
};

/** Loads the default scene, orbits for ~3 s, and records the §8.2 numbers. */
test("measure default scene (human skeleton)", async ({ page }) => {
  // PERF_QUALITY=high|standard|low forces a tier (stored like the user override would be).
  const forced = process.env.PERF_QUALITY;
  await page.addInitScript((q) => {
    localStorage.setItem(
      "zoatomy.settings.v1",
      JSON.stringify({ qualityOverride: q, onboardingDismissed: true }),
    );
  }, forced ?? null);
  const t0 = Date.now();
  // PERF_SYSTEMS=skeletal,muscular measures a scene with those systems shown (default: default scene).
  const systems = process.env.PERF_SYSTEMS;
  // PERF_EXTRA appends query state, e.g. "&xr=1" (X-ray).
  const extra = process.env.PERF_EXTRA ?? "";
  await page.goto(`/?perf=1${systems ? `&sys=${systems}` : ""}${extra}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  const interactiveMs = Date.now() - t0;
  const gpu = await page.evaluate(() => {
    const c = document.createElement("canvas").getContext("webgl2");
    const e = c?.getExtension("WEBGL_debug_renderer_info");
    return e && c ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : "unknown";
  });
  await page.waitForTimeout(1500); // post-processing chunk loads after the first view
  // PERF_WAIT_BVH=1: measure only after the picking BVH prebuild has finished (it works in the
  // background after the first view; owner review 2026-12-24).
  if (process.env.PERF_WAIT_BVH === "1")
    await page.waitForFunction(() => window.__zoatomyPerf?.bvhReadyAt !== undefined, null, {
      timeout: 120_000,
    });
  await page.evaluate(() => {
    const p = window.__zoatomyPerf!;
    p.frames.length = 0;
    if (p.cpuFrames) p.cpuFrames.length = 0;
    if (p.gpuFrames) p.gpuFrames.length = 0;
  });
  // PERF_CUT_DRAG=1: drag the cross-section handle up and down instead of orbiting (ADR 0035).
  const dragCut = process.env.PERF_CUT_DRAG === "1";
  const box = (await (
    dragCut ? page.getByTestId("cut-handle") : page.locator("canvas")
  ).boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 0; i < 180; i++) {
    if (dragCut) await page.mouse.move(cx, cy + Math.sin(i / 15) * 120);
    else await page.mouse.move(cx + Math.sin(i / 20) * 300, cy + Math.cos(i / 30) * 60);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(500);
  const perf = (await page.evaluate(() => window.__zoatomyPerf)) as Perf;
  const f = [...perf.frames].sort((a, b) => a - b);
  const pct = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b);
    const at = (q: number) => v[Math.min(v.length - 1, Math.ceil(q * v.length) - 1)] ?? 0;
    return v.length
      ? { median: Number(at(0.5).toFixed(2)), p95: Number(at(0.95).toFixed(2)), n: v.length }
      : null;
  };
  const p = (q: number) => f[Math.min(f.length - 1, Math.ceil(q * f.length) - 1)] ?? 0;
  const transfer = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .reduce(
        (n, r) =>
          n +
          ((r as PerformanceResourceTiming).transferSize ||
            (r as PerformanceResourceTiming).encodedBodySize ||
            0),
        0,
      ),
  );
  const result = {
    measuredAt: new Date().toISOString(),
    quality: forced ?? "auto",
    gpu,
    timeToInteractiveMs: interactiveMs,
    frames: f.length,
    // CPU (main thread per frame) and GPU (timer query) medians and p95, when available.
    cpuMs: pct(perf.cpuFrames ?? []),
    gpuMs: pct(perf.gpuFrames ?? []),
    medianFrameMs: Number(p(0.5).toFixed(1)),
    p95FrameMs: Number(p(0.95).toFixed(1)),
    approxFps: Number((1000 / (p(0.5) || 1)).toFixed(0)),
    // Share of frames that missed a vsync (≥ 25 ms) vs jitter around the 16.7 ms interval.
    droppedFramesPct: Number(
      ((100 * f.filter((x) => x >= 25).length) / (f.length || 1)).toFixed(1),
    ),
    framesOver18msPct: Number(
      ((100 * f.filter((x) => x > 18).length) / (f.length || 1)).toFixed(1),
    ),
    maxFrameMs: Number((f[f.length - 1] ?? 0).toFixed(1)),
    downloadedKB: Math.round(transfer / 1024),
    stats: perf.stats,
  };
  mkdirSync(".cache/perf", { recursive: true });
  const tag = `${forced ?? "auto"}${systems ? `-${systems.replace(/[^a-z0-9.]+/g, "-")}` : ""}${extra.replace(/[^a-z0-9]+/g, "-")}`;
  writeFileSync(`.cache/perf/latest-${tag}.json`, JSON.stringify(result, null, 2));
  await page.screenshot({ path: `.cache/perf/scene-${tag}.png` });
  console.log(JSON.stringify(result, null, 2));
});
