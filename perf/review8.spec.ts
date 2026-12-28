import { test, type Page } from "@playwright/test";

/** Owner review 8 screenshots (written to .cache/perf/r8/). Filter with -g. */
const ALL =
  "skeletal,muscular,cardiovascular,nervous,integumentary,respiratory,digestive,urinary,reproductive,endocrine,lymphatic";
const OUT = ".cache/perf/r8";
async function open(page: Page, query: string, wait = 1800) {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 90_000,
  });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(wait);
}
async function shot(page: Page, name: string, query: string) {
  await open(page, query);
  await page.locator("canvas").screenshot({ path: `${OUT}/${name}.png` });
}

test("spine with discs, uncut and cut", async ({ page }) => {
  test.setTimeout(300_000);
  await shot(page, "spine-discs", "sys=skeletal&cam=-0.75,1.25,0.25,0,1.2,-0.05");
  await shot(
    page,
    "spine-discs-cut",
    "sys=skeletal&cut=sagittal:0.5&cam=-0.75,1.25,0.25,0,1.2,-0.05",
  );
});

test("skin crossings: knee and foot", async ({ page }) => {
  test.setTimeout(300_000);
  const SKIN = `sys=${ALL}`;
  await shot(page, "skin-foot", `${SKIN}&cam=0.35,0.35,0.55,0.08,0.03,0.05`);
  await shot(page, "skin-foot-top", `${SKIN}&cam=0.12,0.32,0.3,0.1,0.02,0.07`);
  await shot(page, "skin-knee", `${SKIN}&cam=0.25,0.5,0.6,0.0,0.45,0.0`);
});

test("face with skin: eyes not clipped by the lift", async ({ page }) => {
  test.setTimeout(200_000);
  await shot(page, "skin-face", `sys=${ALL}&cam=0.12,1.6,0.42,0,1.59,0.05`);
  await shot(page, "skin-face-oblique", `sys=${ALL}&cam=0.3,1.62,0.25,0.03,1.59,0.06`);
});

const CUTS: [string, string][] = [
  ["cut-sagittal-all", "cut=sagittal:0.5&cam=-2.3,1,0.35,0,0.95,0"],
  ["cut-coronal-all", "cut=coronal:0.5&cam=0.35,1,2.4,0,0.95,0"],
  ["cut-transverse-all", "cut=transverse:0.62:f&cam=0.7,2.05,1.5,0,0.95,0"],
  ["cut-closeup-head", "cut=sagittal:0.5&cam=-0.42,1.63,0.08,0,1.62,0.02"],
  ["cut-closeup-chest", "cut=transverse:0.73:f&cam=0.12,1.78,0.62,0,1.3,0"],
  ["cut-closeup-thigh", "cut=transverse:0.35:f&cam=0.3,0.92,0.5,0.1,0.63,0"],
  ["cut-closeup-humerus", "cut=transverse:0.73:f&cam=-0.12,1.5,0.25,-0.18,1.3,0.0"],
  ["cut-closeup-lung", "cut=transverse:0.73:f&cam=0.05,1.62,0.3,0.06,1.3,0.0"],
  ["cut-closeup-kidney", "cut=coronal:0.5&cam=-0.05,1.12,0.35,-0.06,1.1,0.0"],
];
test("cross-sections for review 7", async ({ page }) => {
  test.setTimeout(900_000);
  const only = process.env.CUTS?.split(",");
  for (const [name, q] of CUTS) {
    if (only && !only.includes(name)) continue;
    await shot(page, name, `sys=${ALL}&${q}`);
    const r = await page.evaluate(() => {
      const c = (window as unknown as { __zoatomyCut?: Record<string, unknown> }).__zoatomyCut!;
      return {
        open: (c.open as string[]).length,
        closedForFill: (c.closedForFill as unknown[]).length,
        rebuildMs: c.rebuildMs,
        contours: [
          c.contourSegments,
          c.contourHidden,
          c.contourSmall,
          c.contourMs,
          c.contourFilterMs,
          c.contourWallMs,
        ],
        crossing: c.crossing,
        watch: [
          ...(c.open as string[]).filter((x) => /humer|lobe/.test(x)).map((x) => `open:${x}`),
          ...(c.closedForFill as { id: string }[])
            .filter((x) => /humer|lobe/.test(x.id))
            .map((x) => `fill:${JSON.stringify(x)}`),
        ],
      };
    });
    console.log(name, JSON.stringify(r));
  }
});

test("cross-section on a phone (review 7)", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `sys=${ALL}`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByTestId("cut-toggle-menu").click();
  await page.getByTestId("cut-transverse").click();
  await page.getByTestId("cut-flip").click();
  await page.getByTestId("cut-position").fill("62");
  await page.getByTestId("cut-transverse").click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/cut-phone.png` });
  await page.getByTestId("cut-collapse").click();
  await page.getByTestId("cut-transverse").click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/cut-phone-collapsed.png` });
});

async function labelShot(page: Page, name: string, query: string, full = false) {
  await open(page, query, 2500);
  await page
    .locator(".label-layer, [data-testid='label']")
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => undefined);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
}
test("labels for review 8", async ({ page }) => {
  test.setTimeout(400_000);
  await labelShot(page, "labels-desktop-body", "lb=1");
  await labelShot(page, "labels-desktop-neck-latin", "lb=1&la=1&cam=-0.25,1.5,0.4,0,1.47,0");
  await page.setViewportSize({ width: 390, height: 844 });
  await labelShot(page, "labels-phone-body", "lb=1");
  await labelShot(page, "labels-phone-zoomed", "lb=1&cam=0,0.45,0.75,0,0.45,0");
  await labelShot(page, "labels-phone-teeth", "lb=1&cam=0,1.55,0.45,0,1.55,0");
});

async function explodeShot(
  page: Page,
  name: string,
  query: string,
  amount: number,
  scope?: "selection",
  isolate = false,
) {
  await open(page, query);
  await page.locator("canvas").focus();
  if (isolate) {
    await page.keyboard.press("i");
    await page.waitForTimeout(800);
    await page.locator("canvas").focus();
  }
  await page.keyboard.press("e");
  if (scope) await page.getByTestId("explode-scope-selection").click();
  await page.getByTestId("explode-amount").fill(String(amount));
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3200);
  await page.locator("canvas").screenshot({ path: `${OUT}/${name}.png` });
}
test("exploded view for review 8", async ({ page }) => {
  test.setTimeout(600_000);
  const only = process.env.EX?.split(",");
  const want = (n: string) => !only || only.includes(n);
  if (want("skeleton")) await explodeShot(page, "explode-skeleton", "sys=skeletal", 100);
  if (want("skull"))
    await explodeShot(
      page,
      "explode-skull",
      "sys=skeletal&sel=hs.group.cranium,hs.bone.mandible&cam=0.35,1.75,0.75,0,1.6,0",
      100,
      "selection",
    );
  if (want("spine"))
    await explodeShot(
      page,
      "explode-spine",
      "sys=skeletal&sel=hs.group.vertebral-column&cam=-1.6,1.2,0.6,0,1.15,0",
      100,
      "selection",
    );
  if (want("hand"))
    await explodeShot(
      page,
      "explode-hand",
      "sys=skeletal&sel=hs.bone.capitate.l&cam=0.55,0.85,0.45,0.3,0.8,0.05",
      100,
      "selection",
    );
  if (want("foot"))
    await explodeShot(
      page,
      "explode-foot",
      "sys=skeletal&sel=hs.bone.navicular.l&cam=0.45,0.35,0.5,0.1,0.05,0.05",
      100,
      "selection",
    );
  if (want("all50")) await explodeShot(page, "explode-all-50", `sys=${ALL}`, 50);
  if (want("all100")) await explodeShot(page, "explode-all-100", `sys=${ALL}`, 100);
  if (want("phone")) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "sys=skeletal");
    await page.getByRole("button", { name: "More" }).click();
    await page.getByTestId("explode-toggle-menu").click();
    await page.getByTestId("explode-amount").fill("80");
    await page.waitForTimeout(3200);
    await page.screenshot({ path: `${OUT}/explode-phone.png` });
  }
});

/** The owner's review 8 screenshot list (written to .cache/perf/r8/final-*.png). */
test("final screenshots for review 8", async ({ page }) => {
  test.setTimeout(900_000);
  const only = process.env.FINAL?.split(",");
  const want = (n: string) => !only || only.includes(n);
  const F = (n: string) => `final-${n}`;
  const head = "cam=-0.42,1.63,0.08,0,1.62,0.02";
  if (want("head-midline"))
    await shot(page, F("head-midline"), `sys=${ALL}&cut=sagittal:0.5&${head}`);
  if (want("head-start"))
    await shot(page, F("head-start"), `sys=${ALL}&cut=sagittal:0.505&${head}`);
  if (want("brainstem"))
    await shot(
      page,
      F("brainstem"),
      `sys=${ALL}&cut=sagittal:0.505&cam=-0.17,1.575,0.0,0,1.565,-0.02`,
    );
  if (want("eyes")) {
    await shot(page, F("eye-left"), "sys=nervous&cam=0.031,1.591,0.115,0.031,1.591,0.073");
    await shot(page, F("eye-right"), "sys=nervous&cam=-0.031,1.591,0.115,-0.031,1.591,0.073");
  }
  if (want("ear")) await shot(page, F("ear"), `sys=${ALL}&cam=0.22,1.6,0.08,0.07,1.585,0.0`);
  if (want("toenails"))
    await shot(page, F("toenails"), `sys=${ALL}&cam=0.12,0.32,0.3,0.1,0.02,0.07`);
  for (const [name, q] of CUTS)
    if (
      ["cut-sagittal-all", "cut-coronal-all", "cut-closeup-chest", "cut-closeup-kidney"].includes(
        name,
      ) &&
      want(name)
    )
      await shot(page, F(name), `sys=${ALL}&${q}`);
  const knee = "cam=0.3,0.52,0.32,0.1,0.47,0.0";
  if (want("knee-menisci")) await shot(page, F("knee-menisci"), `sys=skeletal&${knee}`);
  if (want("knee-ligaments"))
    await shot(page, F("knee-ligaments"), `sys=skeletal,ligaments&${knee}`);
  if (want("pelvis"))
    await shot(page, F("pelvis-symphysis"), "sys=skeletal&cam=0.05,0.93,0.42,0,0.88,0.02");
});
