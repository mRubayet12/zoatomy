import { test, type Page } from "@playwright/test";

/**
 * Screenshots of the organ systems for the owner's anatomy review (real GPU), saved to
 * .cache/perf/<system>-*.png. Run: pnpm perf:measure perf/organs.spec.ts [-g urinary]
 */
async function shot(page: Page, query: string, name: string, view?: string) {
  // `name` is "<system>-<view>".
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  // Wait for the on-demand systems to finish loading.
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  if (view)
    await page
      .getByRole("group", { name: "Orientation cube" })
      .getByRole("button", { name: new RegExp(`^${view} –`) })
      .dispatchEvent("click");
  await page.waitForTimeout(1200);
  await page.keyboard.press("f");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `.cache/perf/${name}.png` });
}

test("look: urinary system (ADR 0022)", async ({ page }) => {
  test.setTimeout(240_000);
  const sel = "sel=hs.sys.urinary";
  await shot(page, `${sel}&sys=urinary`, "urinary-anterior", "A");
  await shot(page, `${sel}&sys=urinary,skeletal`, "urinary-skeleton-anterior", "A");
  await shot(page, `${sel}&sys=urinary,skeletal`, "urinary-skeleton-posterior", "P");
  await shot(page, `${sel}&sys=urinary,skeletal`, "urinary-skeleton-left", "L");
  await shot(
    page,
    `${sel}&sys=urinary,cardiovascular,skeletal:0.3`,
    "urinary-vessels-anterior",
    "A",
  );
  await shot(
    page,
    `sel=hs.group.kidney.l&sys=urinary,cardiovascular`,
    "urinary-vessels-left-kidney",
    "A",
  );
  await shot(
    page,
    `sel=hs.group.urinary-bladder&sys=urinary,skeletal,muscular:0.35`,
    "urinary-bladder-pelvis",
    "A",
  );
});

test("look: respiratory system (ADR 0023)", async ({ page }) => {
  test.setTimeout(240_000);
  const sel = "sel=hs.sys.respiratory";
  await shot(page, `${sel}&sys=respiratory`, "respiratory-anterior", "A");
  await shot(page, `${sel}&sys=respiratory,skeletal`, "respiratory-skeleton-anterior", "A");
  await shot(page, `${sel}&sys=respiratory,skeletal`, "respiratory-skeleton-left", "L");
  await shot(
    page,
    `sel=hs.group.tracheobronchial-tree&sys=respiratory:0.35`,
    "respiratory-airways",
    "A",
  );
  await shot(
    page,
    `sel=hs.group.lungs&sys=respiratory,cardiovascular,skeletal:0.3`,
    "respiratory-vessels",
    "A",
  );
  await shot(page, `sel=hs.pleura&sys=respiratory,skeletal`, "respiratory-pleura", "A");
});

test("look: digestive system (ADR 0024)", async ({ page }) => {
  test.setTimeout(300_000);
  const sel = "sel=hs.sys.digestive";
  await shot(page, `${sel}&sys=digestive`, "digestive-anterior", "A");
  await shot(page, `${sel}&sys=digestive,skeletal`, "digestive-skeleton-anterior", "A");
  await shot(page, `${sel}&sys=digestive,muscular`, "digestive-muscles-left", "L");
  await shot(page, `sel=hs.group.colon&sys=digestive,skeletal:0.3`, "digestive-colon", "A");
  await shot(page, `sel=hs.canal.caecum&sys=digestive`, "digestive-caecum", "A");
  await shot(
    page,
    `sel=hs.canal.right-colic-flexure&sys=digestive`,
    "digestive-right-flexure",
    "A",
  );
  await shot(page, `sel=hs.canal.ileum&sys=digestive`, "digestive-ileum", "A");
  await shot(page, `sel=hs.canal.rectum&sys=digestive,skeletal`, "digestive-rectum-pelvis", "L");
});
