import { test } from "@playwright/test";

/**
 * Measurement only: which structures fill the cut face at given points of a canvas screenshot
 * (owner review 8). Env: Q (query, without perf=1), PTS ("x,y;x,y" in canvas device px).
 * For each structure along the ray: its crossings on the kept side of the plane; an odd count means
 * the point on the cut face lies inside that structure (its fill), even means it is only behind.
 */
test("probe cut face", async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?perf=1&${process.env.Q ?? ""}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 90_000,
  });
  await page.waitForTimeout(2500);
  const box = (await page.locator("canvas").boundingBox())!;
  const dpr = await page.evaluate(() => devicePixelRatio);
  for (const pt of (process.env.PTS ?? "").split(";").filter(Boolean)) {
    const [dx, dy] = pt.split(",").map(Number) as [number, number];
    const r = await page.evaluate(
      ([x, y]) => {
        const w = window as unknown as {
          __zoatomyPickAll: (
            x: number,
            y: number,
          ) => {
            picked: string | null;
            all: { id: string; distance: number; point: [number, number, number] }[];
          };
          __zoatomyCut: { plane: [number, number, number, number] | null };
        };
        const res = w.__zoatomyPickAll(x, y);
        const pl = w.__zoatomyCut.plane;
        const side = (p: [number, number, number]) =>
          pl ? pl[0] * p[0] + pl[1] * p[1] + pl[2] * p[2] + pl[3] : 1;
        const by = new Map<
          string,
          { kept: number; first: number[] | null; firstKept: number[] | null }
        >();
        for (const h of res.all) {
          const e = by.get(h.id) ?? { kept: 0, first: null, firstKept: null };
          if (!e.first) e.first = h.point.map((v) => +v.toFixed(4));
          if (side(h.point) >= 0) {
            e.kept++;
            if (!e.firstKept) e.firstKept = h.point.map((v) => +v.toFixed(4));
          }
          by.set(h.id, e);
        }
        const watch = (globalThis as unknown as { WATCH?: string }).WATCH;
        void watch;
        return {
          plane: pl,
          detail: res.all
            .filter((h) => /sinus|vein\./.test(h.id))
            .map((h) => `${h.id} ${h.point.map((v) => v.toFixed(4)).join(",")}`),
          picked: res.picked,
          rows: [...by]
            .slice(0, 40)
            .map(
              ([id, e]) =>
                `${e.kept % 2 ? "FILL " : "     "}${id} kept=${e.kept} firstKept=${JSON.stringify(e.firstKept)}`,
            ),
        };
      },
      [box.x + dx / dpr, box.y + dy / dpr],
    );
    console.log(
      `\n== ${pt} picked=${r.picked} plane=${JSON.stringify(r.plane)}\n${r.rows.join("\n")}\n  veins: ${r.detail.join(" | ")}`,
    );
  }
});
