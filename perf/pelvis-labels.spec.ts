import { readFileSync, writeFileSync } from "node:fs";
import { test } from "@playwright/test";

/**
 * A pelvis view with the rectum and sigmoid colon labelled (owner review, 2026-12-24). In-scene
 * labels (FR-EXP-06) aren't built yet, so this finds each structure's on-screen area with the
 * perf picking hook and draws labels with leader lines onto the screenshot.
 */
test("pelvis view, rectum and sigmoid colon", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  // The small intestine covers the sigmoid colon from the front: hide it (H, FR-SEL-09), then
  // select and focus the sigmoid colon through search (FR-SRCH-04).
  await page.goto("/?perf=1&sys=digestive,skeletal&sel=hs.group.small-intestine");
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"));
  await page.addStyleTag({ content: "[data-testid='perf-overlay']{display:none!important}" });
  await page.locator("canvas").focus();
  await page.keyboard.press("h");
  await page
    .getByRole("group", { name: "Orientation cube" })
    .getByRole("button", { name: /^A –/ })
    .dispatchEvent("click");
  await page.waitForTimeout(1200);
  await page.getByRole("combobox", { name: "Search structures" }).fill("Sigmoid colon");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  await page.locator("canvas").focus();
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForFunction(() => window.__zoatomyPerf?.bvhReadyAt !== undefined);
  await page.waitForTimeout(800);
  const box = (await page.locator("canvas").boundingBox())!;
  const want = ["hs.canal.rectum", "hs.canal.sigmoid-colon", "hs.canal.descending-colon"];
  const pts: Record<string, [number, number][]> = {};
  for (let y = 0; y < box.height; y += 6)
    for (let x = 0; x < box.width; x += 6) {
      const r = await page.evaluate(
        ([px, py]) => window.__zoatomyPickAll!(px!, py!),
        [box.x + x, box.y + y],
      );
      if (r.picked && want.includes(r.picked)) (pts[r.picked] ??= []).push([x, y]);
    }
  await page.locator("canvas").screenshot({ path: ".cache/perf/review/pelvis-labels-raw.png" });
  const anchors = Object.fromEntries(
    Object.entries(pts).map(([id, p]) => {
      // The visible point nearest the area's centroid, so the leader line ends on the structure.
      const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
      const cy = p.reduce((s, q) => s + q[1], 0) / p.length;
      const best = p.reduce((b, q) =>
        (q[0] - cx) ** 2 + (q[1] - cy) ** 2 < (b[0] - cx) ** 2 + (b[1] - cy) ** 2 ? q : b,
      );
      return [id, { x: best[0] / box.width, y: best[1] / box.height, samples: p.length }];
    }),
  );
  console.log(JSON.stringify(anchors));
  const raw = readFileSync(".cache/perf/review/pelvis-labels-raw.png").toString("base64");
  const labels = [
    ["hs.canal.descending-colon", "Descending colon", 0.95, 0.16, "end"],
    ["hs.canal.sigmoid-colon", "Sigmoid colon (boundary approximate)", 0.95, 0.47, "end"],
    ["hs.canal.rectum", "Rectum", 0.05, 0.93, "start"],
  ].filter(([id]) => anchors[id as string]);
  const png = await page.evaluate(
    async ({ raw, labels, anchors }) => {
      const img = new Image();
      await new Promise((r) => {
        img.onload = r;
        img.src = `data:image/png;base64,${raw}`;
      });
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const s = c.width / 1000;
      for (const [id, text, tx, ty, align] of labels as [
        string,
        string,
        number,
        number,
        string,
      ][]) {
        const a = anchors[id]!;
        const x = a.x * c.width,
          y = a.y * c.height,
          lx = tx * c.width,
          ly = ty * c.height;
        g.strokeStyle = "#2dd4bf";
        g.lineWidth = 2.5 * s;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(lx, ly);
        g.stroke();
        g.fillStyle = "#2dd4bf";
        g.beginPath();
        g.arc(x, y, 6 * s, 0, Math.PI * 2);
        g.fill();
        g.font = `600 ${26 * s}px Helvetica, Arial, sans-serif`;
        g.textAlign = align as CanvasTextAlign;
        g.lineWidth = 5 * s;
        g.strokeStyle = "#0e1014";
        g.strokeText(text, lx, ly - 10 * s);
        g.fillStyle = "#f3f4f6";
        g.fillText(text, lx, ly - 10 * s);
      }
      return c.toDataURL("image/png").split(",")[1]!;
    },
    { raw, labels, anchors },
  );
  writeFileSync(".cache/perf/review/pelvis-labelled.png", Buffer.from(png, "base64"));
});
