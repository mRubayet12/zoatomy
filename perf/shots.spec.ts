import { test, type Page } from "@playwright/test";

/**
 * Screenshots for owner reviews. Env: SHOTS ("name|query;name|query"), OUT (default
 * .cache/perf/r9), VW/VH (CSS viewport, e.g. 390x844 for a phone), WAIT (ms after loading),
 * and per shot a third field of actions ("key:c,click:<selector>,wait:1500").
 */
export const ALL =
  "skeletal,muscular,cardiovascular,nervous,integumentary,respiratory,digestive,urinary,reproductive,endocrine,lymphatic";

async function open(page: Page, query: string, wait: number) {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?${query.replaceAll("$ALL", ALL)}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 120_000,
  });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(wait);
}

test("review shots", async ({ page }) => {
  test.setTimeout(1_200_000);
  const out = process.env.OUT ?? ".cache/perf/r9";
  if (process.env.VW)
    await page.setViewportSize({ width: Number(process.env.VW), height: Number(process.env.VH) });
  for (const item of (process.env.SHOTS ?? "").split(";").filter(Boolean)) {
    const [name, query, actions] = item.split("|") as [string, string, string | undefined];
    await open(page, query, Number(process.env.WAIT ?? 2000));
    // Actions after loading: key:<key>, click:<selector>, wait:<ms>, comma-separated.
    for (const a of (actions ?? "").split(",").filter(Boolean)) {
      const [kind, ...rest] = a.split(":");
      const arg = rest.join(":");
      if (kind === "key") {
        await page.locator("canvas").focus();
        await page.keyboard.press(arg);
      } else if (kind === "click") await page.locator(arg).first().click({ timeout: 15_000 });
      else if (kind === "wait") await page.waitForTimeout(Number(arg));
      else if (kind === "fill") {
        const [sel, value] = arg.split(":") as [string, string];
        await page.locator(sel).first().fill(value);
      } else if (kind === "pick") {
        // pick:<x>/<y> in CSS px within the canvas (needs perf=1): logs the nearest pickable hit
        // and every structure along the ray.
        const [x, y] = arg.split("/").map(Number) as [number, number];
        const box = (await page.locator("canvas").boundingBox())!;
        const r = await page.evaluate(
          ([px, py]) =>
            (
              window as unknown as {
                __zoatomyPickAll: (
                  x: number,
                  y: number,
                ) => { picked: string | null; hits: { id: string }[] };
              }
            ).__zoatomyPickAll(px!, py!),
          [box.x + x, box.y + y],
        );
        console.log(`pick ${x},${y}: ${r.picked} | along: ${r.hits.map((h) => h.id).join(", ")}`);
      } else if (kind === "eval") {
        console.log(`eval: ${JSON.stringify(await page.evaluate(arg))}`);
      } else if (kind === "zoomto") {
        // zoomto:<id regex>/<wheel steps> (needs perf=1): finds the structure on screen, puts the
        // pointer on it and zooms in with the wheel, as a person would (owner review 12).
        const [source, steps] = arg.split("/") as [string, string];
        const box = (await page.locator("canvas").boundingBox())!;
        const spot = await page.evaluate(
          ({ box, source }) => {
            const rx = new RegExp(source);
            const pick = (
              window as unknown as {
                __zoatomyPickAll: (x: number, y: number) => { picked: string | null };
              }
            ).__zoatomyPickAll;
            for (let r = 0; r < 0.45; r += 0.02)
              for (let a = 0; a < Math.PI * 2; a += r ? 0.3 / (r * 10) : 7) {
                const x = box.x + box.width * (0.5 + r * Math.cos(a));
                const y = box.y + box.height * (0.5 + r * Math.sin(a));
                const id = pick(x, y).picked;
                if (id && rx.test(id)) return { x, y, id };
              }
            return null;
          },
          { box, source },
        );
        if (!spot) throw new Error(`zoomto: nothing matching ${source}`);
        console.log(`zoomto: ${spot.id} at ${Math.round(spot.x)},${Math.round(spot.y)}`);
        await page.mouse.move(spot.x, spot.y);
        for (let n = 0; n < Number(steps); n++) {
          await page.mouse.wheel(0, -400);
          await page.waitForTimeout(120);
        }
        await page.locator("main[data-settled='true']").waitFor({ timeout: 60_000 });
        if (process.env.MARK === "1")
          await page.evaluate(({ x, y }) => {
            const d = document.createElement("div");
            d.style.cssText = `position:fixed;left:${x - 7}px;top:${y - 7}px;width:14px;height:14px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #000;pointer-events:none;z-index:99`;
            document.body.appendChild(d);
          }, spot);
      } else if (kind === "press") {
        // press:<selector>:<key>:<times>, e.g. a slider's arrow keys.
        const [sel, key, times] = arg.split(":") as [string, string, string];
        await page.locator(sel).first().focus();
        for (let n = 0; n < Number(times); n++) await page.keyboard.press(key);
      }
    }
    if (process.env.EVAL)
      console.log(`eval: ${JSON.stringify(await page.evaluate(process.env.EVAL))}`);
    if (process.env.PRINTURL) console.log(`${name}: ${decodeURIComponent(page.url())}`);
    // The measurement overlay (?perf=1, needed for picking) isn't part of the review image.
    await page.addStyleTag({ content: "[data-testid='perf-overlay']{display:none!important}" });
    const full = process.env.FULLPAGE === "1";
    if (full) await page.screenshot({ path: `${out}/${name}.png` });
    else await page.locator("canvas").screenshot({ path: `${out}/${name}.png` });
  }
});
