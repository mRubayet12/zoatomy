import { writeFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";

/**
 * Which eye part makes a given patch of the left-eye close-up (owner review 7): each part is hidden
 * in turn and the patch's mean brightness compared with all parts shown. Env: CAM, BOX (x,y,w,h in
 * device px), PARTS (comma list of structure IDs).
 */
const CAM = process.env.CAM ?? "0.031,1.591,0.115,0.031,1.591,0.073";
const [bx, by, bw, bh] = (process.env.BOX ?? "990,480,120,120").split(",").map(Number) as [
  number,
  number,
  number,
  number,
];
async function patch(page: Page, query: string, hide: boolean): Promise<number> {
  await page.goto(`/?sys=nervous&cam=${CAM}&${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  await page.locator("canvas").focus();
  if (hide) await page.keyboard.press("h");
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1200);
  const png = await page.locator("canvas").screenshot();
  if (process.env.SHOT)
    writeFileSync(process.env.SHOT.replace(".png", `-${hide ? query.slice(4) : "base"}.png`), png);
  return page.evaluate(
    async ({ b64, box }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(box[0], box[1], box[2], box[3]).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4)
        s += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      return s / (d.length / 4);
    },
    { b64: png.toString("base64"), box: [bx, by, bw, bh] },
  );
}
test("eye parts", async ({ page }) => {
  test.setTimeout(600_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  const base = await patch(page, "", false);
  console.log(`all shown: ${base.toFixed(1)}`);
  for (const id of (process.env.PARTS ?? "").split(",").filter(Boolean)) {
    const v = await patch(page, `sel=${id}`, true);
    console.log(`${id} hidden: ${v.toFixed(1)} (${(v - base).toFixed(1)})`);
  }
});
