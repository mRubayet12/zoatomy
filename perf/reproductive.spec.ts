import { test, type Page } from "@playwright/test";

/** Views for the owner's review of the male reproductive system (2026-12-24, ADR 0027). */
async function open(page: Page, query: string, settings: Record<string, unknown> = {}) {
  await page.addInitScript(
    (extra) =>
      localStorage.setItem(
        "zoatomy.settings.v1",
        JSON.stringify({ onboardingDismissed: true, ...extra }),
      ),
    settings,
  );
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
}
async function snap(
  page: Page,
  name: string,
  opts: { view?: string; focus?: boolean; hide?: boolean } = {},
) {
  await page.locator("canvas").focus();
  if (opts.hide) await page.keyboard.press("h");
  if (opts.view)
    await page
      .getByRole("group", { name: "Orientation cube" })
      .getByRole("button", { name: new RegExp(`^${opts.view} –`) })
      .dispatchEvent("click");
  await page.waitForTimeout(1200);
  if (opts.focus) {
    await page.locator("canvas").focus();
    await page.keyboard.press("f");
    await page.waitForTimeout(1400);
  }
  await page.locator("canvas").focus();
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1200);
  await page.locator("canvas").screenshot({ path: `.cache/perf/review/${name}.png` });
}

test("reproductive: front, side, close-up, with skin", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "sys=reproductive,skeletal&sel=hs.sys.reproductive");
  await snap(page, "reproductive-front", { view: "A", focus: true });
  // Side view without the skeleton (the femurs hide the organs), with the urinary organs for context.
  await open(page, "sys=reproductive,urinary&sel=hs.sys.reproductive");
  await snap(page, "reproductive-side", { view: "L", focus: true });
  await open(page, "sys=reproductive,urinary&sel=hs.group.prostate");
  await snap(page, "reproductive-closeup-prostate", { view: "L", focus: true });
  await open(page, "sys=reproductive,integumentary&sel=hs.sys.reproductive");
  await snap(page, "reproductive-with-skin", { view: "A", focus: true });
});

test("urethra and ductus deferens: side and close-up (owner, 2026-12-24)", async ({ page }) => {
  test.setTimeout(240_000);
  // The whole urethra (HuBMAP prostatic and membranous parts, Z-Anatomy spongy part) in the penis.
  await open(page, "sys=reproductive,urinary&sel=hs.group.urethra");
  await snap(page, "urethra-side", { view: "L", focus: true });
  // The join at the bulb of the penis.
  await open(page, "sys=reproductive,urinary&sel=hs.urinary.membranous-part-of-male-urethra");
  await snap(page, "urethra-closeup-bulb", { view: "L", focus: true });
  // The tip of the glans: the urethra ends at the external orifice.
  await open(page, "sys=reproductive&sel=hs.genital.glans-penis");
  await snap(page, "urethra-closeup-glans", { view: "L", focus: true });
  // Ductus deferens: both sides, then the left splice up close.
  await open(page, "sys=reproductive,urinary&sel=hs.duct.ductus-deferens");
  await snap(page, "ductus-side", { view: "L", focus: true });
  await snap(page, "ductus-front", { view: "A", focus: true });
  await open(page, "sys=reproductive,urinary&sel=hs.duct.ductus-deferens.l");
  await snap(page, "ductus-closeup-left", { view: "A", focus: true });
});

test("eye and pylorus close-ups", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "sys=nervous&sel=hs.eye.iris.l");
  await snap(page, "closeup-eye-left", { view: "A", focus: true });
  await open(page, "sys=nervous&sel=hs.eye.iris.r");
  await snap(page, "closeup-eye-right", { view: "A", focus: true });
  // Zonular fibres isolated: their natural colour (the preset's naturalPreset).
  await open(page, "sys=nervous&sel=hs.eye.zonular-fibres.l&iso=1");
  await snap(page, "closeup-eye-zonule-isolated", { view: "A", focus: true });
  await open(page, "sys=digestive&sel=hs.liver&cam=-0.05,1.15,0.16,-0.021,1.132,0.05");
  await snap(page, "closeup-pylorus", { hide: true });
});

test("endocrine and lymphatic systems: front and side", async ({ page }) => {
  test.setTimeout(240_000);
  for (const [sys, root] of [
    ["endocrine", "hs.sys.endocrine"],
    ["lymphatic", "hs.sys.lymphatic"],
  ] as const) {
    for (const [view, name] of [
      ["A", "front"],
      ["L", "side"],
    ] as const) {
      // Lymph nodes are a few millimetres: shown alone, without the skeleton, so they stay visible.
      await open(page, `sys=${sys === "lymphatic" ? sys : `${sys},skeletal:0.25`}&sel=${root}`);
      await snap(page, `${sys}-${name}`, { view, focus: true });
    }
  }
});

test("lymphatic and endocrine viewed alone: faint skeleton, nodes visible (owner, 2026-12-24)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await open(page, "sys=lymphatic");
  await snap(page, "lymphatic-body", { view: "A" });
  await page.screenshot({ path: ".cache/perf/review/lymphatic-body-panel.png" });
  await open(page, "sys=lymphatic", { showContext: false });
  await snap(page, "lymphatic-body-no-context", { view: "A" });
  await open(page, "sys=lymphatic&sel=hs.group.axillary-nodes");
  await snap(page, "lymphatic-zoomed-axilla", { view: "A", focus: true });
  await open(page, "sys=lymphatic&sel=hs.group.lymph-nodes-of-neck");
  await snap(page, "lymphatic-zoomed-neck", { view: "L", focus: true });
  await open(page, "sys=endocrine");
  await snap(page, "endocrine-body", { view: "A" });
});

test("attributions page: desktop and phone (owner, 2026-12-24)", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "");
  await page.goto("/#attributions");
  await page.getByTestId("attribution-asset").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/perf/review/attributions-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByTestId("attribution-asset").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/perf/review/attributions-phone.png" });
});
