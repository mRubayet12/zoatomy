import { test, type Page } from "@playwright/test";

/**
 * Owner's screenshot review (2026-12-23): reproduces each reported problem in the current build.
 * REVIEW_TAG=before|after names the files: .cache/perf/review/<tag>-<item>.png.
 * Run: pnpm perf:measure perf/review.spec.ts
 */
const tag = process.env.REVIEW_TAG ?? "before";

async function open(page: Page, query: string) {
  await page.addInitScript(() =>
    localStorage.setItem(
      "zoatomy.settings.v1",
      JSON.stringify({ qualityOverride: null, onboardingDismissed: true }),
    ),
  );
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
}

/** Frame `sel` from a view (view-cube face), optionally keep it selected, then screenshot. */
async function shot(
  page: Page,
  name: string,
  query: string,
  opts: { view?: string; keepSelection?: boolean; zoomOut?: number; canvasOnly?: boolean } = {},
) {
  await open(page, query);
  if (opts.view)
    await page
      .getByRole("group", { name: "Orientation cube" })
      .getByRole("button", { name: new RegExp(`^${opts.view} –`) })
      .dispatchEvent("click");
  await page.waitForTimeout(1200);
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1400);
  for (let i = 0; i < (opts.zoomOut ?? 0); i++) {
    await page.keyboard.press("-");
    await page.waitForTimeout(250);
  }
  if (!opts.keepSelection) await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  const target = opts.canvasOnly === false ? page : page.locator("canvas");
  await target.screenshot({ path: `.cache/perf/review/${tag}-${name}.png` });
}

test.describe.configure({ timeout: 120_000 });

test("6 brainstem meets the spinal cord", async ({ page }) => {
  await shot(
    page,
    "06-brainstem-lateral",
    "sys=nervous&sel=hs.brain.pyramidal-part-of-medulla-oblongata.l",
    { view: "L", zoomOut: 4 },
  );
  await shot(
    page,
    "06-brainstem-posterior",
    "sys=nervous,skeletal:0.25&sel=hs.brain.pyramidal-part-of-medulla-oblongata.l",
    { view: "P", zoomOut: 4 },
  );
});

test("7 temporal bone behind the ear", async ({ page }) => {
  await shot(page, "07-mastoid-right", "sys=skeletal,nervous&sel=hs.bone.temporal.r", {
    view: "R",
    zoomOut: 1,
  });
  await shot(page, "07-mastoid-left", "sys=skeletal,nervous&sel=hs.bone.temporal.l", {
    view: "L",
    zoomOut: 1,
  });
});

test("8 brain, tentorium and skull", async ({ page }) => {
  await shot(
    page,
    "08-brain-tentorium",
    "sys=nervous,skeletal:0.3&sel=hs.meninx.tentorium-cerebelli",
    { view: "L", zoomOut: 3 },
  );
});

test("9 eyes", async ({ page }) => {
  await shot(page, "09-eyes-anterior", "sys=nervous&sel=hs.group.eyeball", { view: "A" });
  await shot(page, "09-eyes-left", "sys=nervous&sel=hs.eye.iris.l", { view: "A", zoomOut: 1 });
  await shot(page, "09-eyes-right", "sys=nervous&sel=hs.eye.iris.r", { view: "A", zoomOut: 1 });
});

test("10 skin only: eyes and eyebrows", async ({ page }) => {
  await shot(page, "10-skin-face", "sys=integumentary&sel=hs.hair.hairs-of-eyebrow", {
    view: "A",
    zoomOut: 3,
  });
});

test("11 ear with the skin", async ({ page }) => {
  await shot(page, "11-ear-left", "sys=integumentary&sel=hs.skin.auricle.l", {
    view: "L",
    zoomOut: 2,
  });
});

test("12 selected organs keep their colour", async ({ page }) => {
  await shot(page, "12-liver-unselected", "sys=digestive&sel=hs.liver", { view: "A" });
  await shot(page, "12-liver-selected", "sys=digestive&sel=hs.liver", {
    view: "A",
    keepSelection: true,
  });
  await shot(page, "12-kidney-selected", "sys=urinary&sel=hs.urinary.kidney-capsule.l", {
    view: "A",
    keepSelection: true,
    zoomOut: 2,
  });
});

test("13 hover, label and selection", async ({ page }) => {
  await open(page, "sys=skeletal,muscular&sel=hs.muscle.long-head-of-biceps-brachii.l");
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1500);
  const box = (await page.locator("canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `.cache/perf/review/${tag}-13-hover.png` });
});

test("15 phone default view", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  await open(page, "");
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `.cache/perf/review/${tag}-15-phone.png` });
  await ctx.close();
});

test("10b Surface anatomy preset: skin with the eyeballs", async ({ page }) => {
  await open(page, "sys=integumentary");
  await page.getByRole("button", { name: "Presets" }).click();
  await page.getByRole("menuitem", { name: "Surface anatomy" }).click();
  await page.waitForTimeout(500);
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  // Frame the eyes through search (FR-SRCH-04), then step back to show the face.
  await page.getByRole("combobox", { name: "Search structures" }).fill("Eyeball");
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  await page.locator("canvas").focus();
  await page.keyboard.press("Escape");
  for (let i = 0; i < 4; i++) await page.keyboard.press("-");
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1500);
  await page.locator("canvas").screenshot({
    path: `.cache/perf/review/${process.env.REVIEW_TAG ?? "after"}-10b-surface-anatomy.png`,
  });
});
