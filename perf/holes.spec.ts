import { test } from "@playwright/test";

/**
 * Measurement only (owner review 9): which structures are the first surface a ray meets in a grid
 * over the canvas, other than the integumentary system, i.e. what shows through holes in the skin.
 * Env: Q (query, without perf=1), STEP (grid step in CSS px, default 6),
 * RECT ("x0,y0,x1,y1" in CSS px within the canvas, default the whole canvas).
 */
test("what shows through the skin", async ({ page }) => {
  test.setTimeout(600_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?perf=1&${process.env.Q ?? ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 120_000,
  });
  await page.waitForTimeout(2500);
  const box = (await page.locator("canvas").boundingBox())!;
  const step = Number(process.env.STEP ?? 6);
  const rect = (process.env.RECT ?? `0,0,${box.width},${box.height}`).split(",").map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const r = await page.evaluate(
    ([bx, by, step, x0, y0, x1, y1, fastN]) => {
      const process_fast = fastN === 1;
      const w = window as unknown as {
        __zoatomyPickAll: (
          x: number,
          y: number,
          pickOnly?: boolean,
        ) => { picked: string | null; all: { id: string; point: [number, number, number] }[] };
      };
      const skin = /^hs\.(skin|hair|nail)/;
      const by2 = new Map<string, { n: number; sum: number[]; px: number[] }>();
      let rays = 0;
      for (let y = y0!; y < y1!; y += step!)
        for (let x = x0!; x < x1!; x += step!) {
          const fast = process_fast;
          const res = w.__zoatomyPickAll(bx! + x, by! + y, fast);
          const h = fast
            ? res.picked
              ? { id: res.picked, point: [x, y, 0] as [number, number, number] }
              : undefined
            : res.all[0];
          rays++;
          if (!h || skin.test(h.id)) continue;
          const e = by2.get(h.id) ?? { n: 0, sum: [0, 0, 0], px: [x, y] };
          e.n++;
          for (let i = 0; i < 3; i++) e.sum[i]! += h.point[i]!;
          by2.set(h.id, e);
        }
      return {
        rays,
        rows: [...by2]
          .sort((a, b) => b[1].n - a[1].n)
          .map(
            ([id, e]) =>
              `${String(e.n).padStart(5)} ${id} mean=${e.sum.map((v) => (v / e.n).toFixed(4)).join(",")} px=${e.px.join(",")}`,
          ),
      };
    },
    [box.x, box.y, step, ...rect, process.env.FAST ? 1 : 0],
  );
  console.log(`rays ${r.rays}\n${r.rows.join("\n")}`);
});
