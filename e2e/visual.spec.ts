import { expect, test, type Page } from "@playwright/test";

/**
 * Visual regression baselines of the 3D canvas (CLAUDE.md §10.1). Fixed viewport, DPR 1, reduced
 * motion, software WebGL. Baselines are per platform; only macOS baselines exist so far (owner's
 * machine), so other platforms skip until their baselines are generated and reviewed.
 * Update after an intended visual change: pnpm e2e visual --update-snapshots (then review the PNGs).
 */
test.skip(process.platform !== "darwin", "Visual baselines exist for macOS only so far.");
// Baselines are Chromium's (software WebGL renders differ between engines); Firefox and WebKit run
// every other test (owner review 10).
test.skip(({ browserName }) => browserName !== "chromium", "Visual baselines are Chromium's.");

async function shot(page: Page, query: string, name: string) {
  await page.goto(`/${query}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  // Post-processing loads after the first view; settled includes it (owner review 12).
  await expect(page.locator("main[data-settled='true']")).toBeVisible({ timeout: 30_000 });
  // Baselines cover the 3D rendering only, not the UI drawn over it.
  await page.addStyleTag({
    content: "[data-testid='viewport-ui'] { visibility: hidden !important; }",
  });
  // Same comparison; up to 30 s for the canvas to hold still on software WebGL under load
  // (owner review 11: the 5 s default ran out while three browsers ran at once).
  await expect(page.locator("canvas")).toHaveScreenshot(name, {
    maxDiffPixelRatio: 0.01,
    timeout: 30_000,
  });
}

test("fixture: default view", async ({ page }) => {
  await shot(page, "?sp=fixture-species", "fixture-default.png");
});

test("fixture: selection highlight", async ({ page }) => {
  await shot(page, "?sp=fixture-species&sel=fx.frame.core", "fixture-selected.png");
});

test("human skeleton: default view and selection", async ({ page, request }) => {
  // Two human scenes on software WebGL: the human tests' limit (human.spec.ts), not the default 30 s.
  test.setTimeout(120_000);
  const index = (await (await request.get("/generated/species-index.json")).json()) as {
    species: { id: string }[];
  };
  test.skip(!index.species.some((s) => s.id === "homo-sapiens"), "Human content not built.");
  await shot(page, "", "human-default.png");
  await shot(page, "?sel=hs.bone.femur.l", "human-selected.png");
});
