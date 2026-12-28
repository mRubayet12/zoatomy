import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { test } from "@playwright/test";

/**
 * Side-by-side before | after images for the owner's review items (review.spec.ts writes both
 * halves with REVIEW_TAG=before and =after). Output: .cache/perf/review/compare-<item>.png.
 */
test("before | after comparisons", async ({ page }) => {
  test.setTimeout(180_000);
  const dir = ".cache/perf/review/";
  await page.goto("about:blank");
  for (const f of readdirSync(dir).filter((f) => f.startsWith("after-"))) {
    const item = f.slice("after-".length, -".png".length);
    if (!existsSync(`${dir}before-${item}.png`)) continue;
    const [b, a] = [`${dir}before-${item}.png`, `${dir}${f}`].map((p) =>
      readFileSync(p).toString("base64"),
    );
    const png = await page.evaluate(
      async ([b, a]) => {
        const load = (s: string) =>
          new Promise<HTMLImageElement>((r) => {
            const i = new Image();
            i.onload = () => r(i);
            i.src = `data:image/png;base64,${s}`;
          });
        const [ib, ia] = await Promise.all([load(b!), load(a!)]);
        const h = 900;
        const wb = (ib.width * h) / ib.height,
          wa = (ia.width * h) / ia.height,
          gap = 16,
          bar = 56;
        const c = document.createElement("canvas");
        c.width = Math.round(wb + gap + wa);
        c.height = h + bar;
        const g = c.getContext("2d")!;
        g.fillStyle = "#0e1014";
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(ib, 0, bar, wb, h);
        g.drawImage(ia, wb + gap, bar, wa, h);
        g.font = "600 30px Helvetica, Arial, sans-serif";
        g.fillStyle = "#f3f4f6";
        g.fillText("Before", 16, 38);
        g.fillText("After (current build)", wb + gap + 16, 38);
        return c.toDataURL("image/png").split(",")[1]!;
      },
      [b, a],
    );
    writeFileSync(`${dir}compare-${item}.png`, Buffer.from(png, "base64"));
  }
});
