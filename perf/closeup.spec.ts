import { test } from "@playwright/test";
/** Close-ups for internal look checks (materials, normals, shadows). Saved to .cache/perf/. */
for (const [name, q] of [
  ["skull", "/?sel=hs.bone.frontal"],
  ["hand", "/?sel=hs.group.bones-of-free-part-of-upper-limb"],
  ["phalanx", "/?sel=hs.bone.distal-phalanx-of-first-finger-of-hand.l"],
  ["full", "/"],
] as const) {
  test(`closeup ${name}`, async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "zoatomy.settings.v1",
        JSON.stringify({ qualityOverride: null, onboardingDismissed: true }),
      ),
    );
    await page.goto(q);
    await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    if (name !== "full") {
      await page.keyboard.press("Escape");
      await page.goto(q);
      await page.locator("main[data-scene-ready='true']").waitFor();
      await page.waitForTimeout(800);
      await page.keyboard.press("f");
      await page.keyboard.press("Escape");
    }
    await page.waitForTimeout(1800);
    // The drawing buffer must match the screen's pixel density (no upscaled canvas, ADR 0007).
    const res = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      const gl2 = document.createElement("canvas").getContext("webgl2");
      return {
        w: c.width,
        css: c.clientWidth,
        dpr: devicePixelRatio,
        maxSamples: gl2 ? Number(gl2.getParameter(gl2.MAX_SAMPLES)) : 0,
      };
    });
    console.log(
      `${name}: canvas ${res.w}px for ${res.css} CSS px at DPR ${res.dpr}; MAX_SAMPLES ${res.maxSamples}`,
    );
    if (res.w !== Math.round(res.css * res.dpr)) throw new Error("canvas is upscaled");
    await page.locator("canvas").screenshot({ path: `.cache/perf/closeup-${name}.png` });
  });
}

/** Selection outline and hover on batched muscles (ADR 0009). */
test("closeup selected muscle with hover", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "zoatomy.settings.v1",
      JSON.stringify({ qualityOverride: null, onboardingDismissed: true }),
    ),
  );
  await page.goto("/?sys=skeletal,muscular&sel=hs.muscle.long-head-of-biceps-brachii.l");
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1500);
  const box = (await page.locator("canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5);
  await page.waitForTimeout(600);
  await page.locator("canvas").screenshot({ path: ".cache/perf/closeup-muscle-selected.png" });
});

/** Ad-hoc look check: CLOSEUP_URL=<query> CLOSEUP_NAME=<file suffix>. */
test("closeup custom", async ({ page }) => {
  const url = process.env.CLOSEUP_URL;
  test.skip(!url, "set CLOSEUP_URL");
  // CLOSEUP_QUALITY=high|standard|low forces a tier.
  await page.addInitScript(
    (q) =>
      localStorage.setItem(
        "zoatomy.settings.v1",
        JSON.stringify({ qualityOverride: q, onboardingDismissed: true }),
      ),
    process.env.CLOSEUP_QUALITY ?? null,
  );
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      console.log(`[browser ${m.type()}] ${m.text().slice(0, 400)}`);
  });
  await page.goto(url!);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2500);
  await page
    .locator("canvas")
    .screenshot({ path: `.cache/perf/closeup-${process.env.CLOSEUP_NAME ?? "custom"}.png` });
});
