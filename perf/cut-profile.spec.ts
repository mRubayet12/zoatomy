import { test } from "@playwright/test";

/** CPU profile of the cross-section plane moving every frame (owner review 7, Part 3). */
const ALL =
  "skeletal,muscular,cardiovascular,nervous,integumentary,respiratory,digestive,urinary,reproductive,endocrine,lymphatic";
test("profile: plane moving", async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?sys=${ALL}&cut=transverse:0.62:f&cutanim=${process.env.ANIM ?? "1"}&perf=1`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 90_000,
  });
  await page.waitForTimeout(8000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  await page.waitForTimeout(5000);
  const { profile } = (await cdp.send("Profiler.stop")) as unknown as {
    profile: {
      nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[];
      samples: number[];
    };
  };
  const self = new Map<string, number>();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const s of profile.samples) {
    const n = byId.get(s)!;
    const f = n.callFrame;
    const k = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber}`;
    self.set(k, (self.get(k) ?? 0) + 1);
  }
  const total = profile.samples.length;
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  for (const [k, v] of top) console.log("PROF", ((v / total) * 100).toFixed(1) + "%", k);
});
