import { readFileSync } from "node:fs";
import { test, type Page } from "@playwright/test";

/**
 * Screenshots for the placement list (owner review 2026-12-24; `pnpm assets:check:placement`
 * writes the list). Per listed structure (left side of pairs; both kidneys), one sheet: the
 * structure and the neighbour it goes into, isolated | the structure alone over a faint ghost.
 * Output: .cache/perf/review/placement-NN-<id>.png.
 */
type Row = {
  check: string;
  subject: string;
  ids: string[];
  overlap: { with: string; withId?: string; depth: number; share: number } | null;
  gap: number;
  nearest: string;
};
const data = JSON.parse(
  readFileSync("assets-pipeline/reports/homo-sapiens.placement.json", "utf8"),
) as { threshold: number; rows: Row[] };
const listed = data.rows.filter(
  (r) =>
    ((r.overlap && r.overlap.depth > data.threshold) || r.gap > data.threshold) &&
    (!r.ids[0]?.endsWith(".r") || r.check === "Kidneys"),
);

async function shot(page: Page, query: string, view: string): Promise<string> {
  await page.goto(`/?sys=muscular,skeletal,urinary&${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  const canvas = page.locator("canvas");
  await canvas.focus();
  await page
    .getByRole("group", { name: "Orientation cube" })
    .getByRole("button", { name: new RegExp(`^${view} –`) })
    .dispatchEvent("click");
  await page.waitForTimeout(1200);
  await canvas.focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1400);
  await page.mouse.move(2, 2);
  return (await canvas.screenshot()).toString("base64");
}

test("placement list: one sheet per listed structure", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  let n = 0;
  for (const r of listed) {
    n++;
    const subject = r.ids[0]!;
    const view = r.check === "Kidneys" ? "P" : "A";
    const pair = await shot(
      page,
      `sel=${subject}${r.overlap?.withId ? `,${r.overlap.withId}` : ""}&iso=1`,
      view,
    );
    const alone = await shot(page, `sel=${subject}&iso=1`, view);
    const caption = r.overlap
      ? `${r.subject}: ${(r.overlap.depth * 1000).toFixed(1)} mm into ${r.overlap.with} (${(100 * r.overlap.share).toFixed(0)} % of its vertices)`
      : `${r.subject}: floats ${(r.gap * 1000).toFixed(1)} mm from ${r.nearest}`;
    await page.goto("about:blank");
    const png = await page.evaluate(
      async ([a, b, text, left, right]) => {
        const load = (s: string) =>
          new Promise<HTMLImageElement>((res) => {
            const i = new Image();
            i.onload = () => res(i);
            i.src = `data:image/png;base64,${s}`;
          });
        const [ia, ib] = await Promise.all([load(a!), load(b!)]);
        const h = 800,
          bar = 96,
          gap = 16;
        const wa = (ia.width * h) / ia.height,
          wb = (ib.width * h) / ib.height;
        const c = document.createElement("canvas");
        c.width = Math.round(wa + gap + wb);
        c.height = h + bar;
        const g = c.getContext("2d")!;
        g.fillStyle = "#0e1014";
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(ia, 0, bar, wa, h);
        g.drawImage(ib, wa + gap, bar, wb, h);
        g.fillStyle = "#e6e8eb";
        g.font = "600 26px Helvetica, Arial, sans-serif";
        g.fillText(text!, 16, 36);
        g.font = "22px Helvetica, Arial, sans-serif";
        g.fillStyle = "#9aa3ad";
        g.fillText(left!, 16, 80);
        g.fillText(right!, wa + gap + 16, 80);
        return c.toDataURL("image/png").split(",")[1]!;
      },
      [
        pair,
        alone,
        caption,
        "With the neighbour, both isolated",
        "Alone, the rest as a faint ghost",
      ],
    );
    const slug = subject.replace(/[^a-z0-9.-]/g, "-");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(
      `.cache/perf/review/placement-${String(n).padStart(2, "0")}-${slug}.png`,
      Buffer.from(png, "base64"),
    );
  }
});
