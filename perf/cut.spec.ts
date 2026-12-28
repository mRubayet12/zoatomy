import { test, type Page } from "@playwright/test";

/** Cross-sections for the owner's review (ADR 0035): all systems on unless stated. */
const ALL =
  "skeletal,muscular,cardiovascular,nervous,integumentary,respiratory,digestive,urinary,reproductive,endocrine,lymphatic";
const NOT_SKELETON = ALL.split(",")
  .filter((s) => s !== "skeletal")
  .join(".");
async function open(page: Page, query: string) {
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(`/?${query}`);
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 90_000,
  });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1800);
}
const shots: [string, string][] = [
  ["cut-sagittal-all", "cut=sagittal:0.5&cam=-2.3,1,0.35,0,0.95,0"],
  ["cut-coronal-all", "cut=coronal:0.5&cam=0.35,1,2.4,0,0.95,0"],
  ["cut-transverse-all", "cut=transverse:0.62:f&cam=0.7,2.05,1.5,0,0.95,0"],
  ["cut-closeup-head", "cut=sagittal:0.5&cam=-0.42,1.63,0.08,0,1.62,0.02"],
  ["cut-closeup-chest", "cut=transverse:0.73:f&cam=0.12,1.78,0.62,0,1.3,0"],
  ["cut-closeup-thigh", "cut=transverse:0.35:f&cam=0.3,0.92,0.5,0.1,0.63,0"],
  [
    "cut-closeup-thigh-skeleton-whole",
    `cut=transverse:0.35:f:${NOT_SKELETON}&cam=0.3,0.92,0.5,0.1,0.63,0`,
  ],
];
test("cross-sections: three directions, close-ups, skeleton whole", async ({ page }) => {
  test.setTimeout(600_000);
  for (const [name, q] of shots) {
    await open(page, `sys=${ALL}&${q}`);
    await page.locator("canvas").screenshot({ path: `.cache/perf/review/${name}.png` });
    const r = await page.evaluate(
      () => (window as unknown as { __zoatomyCut?: unknown }).__zoatomyCut,
    );
    console.log(name, JSON.stringify(r).slice(0, 300));
  }
});
test("cross-section on a phone, with its controls", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `sys=${ALL}&cam=0.5,1.75,1.1,0,1.15,0`);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByTestId("cut-toggle-menu").click();
  await page.getByTestId("cut-transverse").click();
  await page.getByTestId("cut-flip").click();
  await page.getByTestId("cut-position").fill("62");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: ".cache/perf/review/cut-phone.png" });
});
