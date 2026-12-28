import { test } from "@playwright/test";

/** Which structure shows at given points of the left-eye close-up (owner review 2026-12-24). */
test("eye probe", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() =>
    localStorage.setItem("zoatomy.settings.v1", JSON.stringify({ onboardingDismissed: true })),
  );
  await page.goto(process.env.Q ?? "/?sys=nervous&sel=hs.eye.cornea.l");
  await page.locator("main[data-scene-ready='true']").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  const canvas = page.locator("canvas");
  await canvas.focus();
  if (process.env.NOFOCUS) {
    await page.keyboard.press(process.env.HIDE ? "h" : "Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1500);
    if (process.env.SHOT) await canvas.screenshot({ path: process.env.SHOT });
    const b = (await canvas.boundingBox())!;
    for (const [x, y] of JSON.parse(process.env.PTS ?? "[]") as [number, number][]) {
      await page.mouse.move(b.x + x / 2, b.y + y / 2);
      await page.waitForTimeout(400);
      console.log(
        `${x},${y}: ${await page
          .getByTestId("hover-tooltip")
          .textContent()
          .catch(() => "")}`,
      );
    }
    return;
  }
  await page
    .getByRole("group", { name: "Orientation cube" })
    .getByRole("button", { name: /^A –/ })
    .dispatchEvent("click");
  await page.waitForTimeout(1200);
  await canvas.focus();
  await page.keyboard.press("f");
  await page.waitForTimeout(1400);
  if (process.env.HIDE) await page.keyboard.press("h");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  console.log("URL " + page.url());
  if (process.env.SHOT) await canvas.screenshot({ path: process.env.SHOT });
  const box = (await canvas.boundingBox())!;
  // Canvas screenshot pixels are device pixels (DPR 2).
  const pts = JSON.parse(process.env.PTS ?? "[]") as [number, number][];
  for (const [x, y] of pts) {
    await page.mouse.move(box.x + x / 2, box.y + y / 2);
    await page.waitForTimeout(400);
    const tip = await page
      .getByTestId("hover-tooltip")
      .textContent()
      .catch(() => "");
    console.log(`${x},${y}: ${tip}`);
  }
});
