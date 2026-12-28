import { expect, test, type Page } from "@playwright/test";

/** Phase 2 viewer features on the fixture species (no Blender needed, runs in CI). */

async function open(page: Page, query = "") {
  await page.goto(`/?sp=fixture-species${query}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 20_000 });
  // The first view is framed and nothing moves (owner review 12: act on a clear state).
  await expect(page.locator("main[data-settled='true']")).toBeVisible();
}

test("search: type, arrow, Enter selects and reveals the structure (FR-SRCH-01..04)", async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press("/");
  const box = page.getByRole("combobox", { name: "Search structures" });
  await expect(box).toBeFocused();
  await box.fill("leg");
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await expect(options.filter({ hasText: "Leg post" })).toHaveCount(3); // the pair group and both sides
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(page.getByTestId("info-title")).toHaveText(/^Leg post/);
  await expect(page.getByRole("treeitem", { selected: true })).toBeVisible();
});

test("search finds Latin names, tolerates typos, and explains empty results", async ({ page }) => {
  await open(page);
  const box = page.getByRole("combobox", { name: "Search structures" });
  await box.fill("nodus");
  await expect(page.getByRole("option").first()).toContainText("Signal node");
  await box.fill("sgnal nod");
  await expect(page.getByRole("option").first()).toContainText("Signal node");
  await box.fill("zzzzqq");
  await expect(page.getByText(/No results for/)).toBeVisible();
});

test("search reveals a hidden structure when chosen", async ({ page }) => {
  await open(page, "&sys=fx-frame");
  const box = page.getByRole("combobox", { name: "Search structures" });
  await box.fill("dome");
  await box.press("Enter");
  await expect(page.getByTestId("info-title")).toHaveText("Dome shell");
  await expect(page.getByText("This structure is hidden.")).toHaveCount(0);
});

test("view cube faces come from the species' views and move the camera", async ({ page }) => {
  await open(page);
  const cube = page.getByRole("group", { name: "Orientation cube" });
  // All six faces exist; those turned mostly away are hidden from pointer and screen readers
  // (owner review 10), so count them in the DOM.
  await expect(cube.locator("button")).toHaveCount(6);
  await expect(cube.locator("button[aria-label^='Dor']")).toBeAttached();
  await expect(page).toHaveURL(/cam=/);
  const before = new URL(page.url()).searchParams.get("cam");
  // From the default lateral view the cranial face is edge-on, so trigger the button directly.
  await cube.locator("button[aria-label^='Cr']").dispatchEvent("click");
  await expect.poll(() => new URL(page.url()).searchParams.get("cam")).not.toBe(before);
});

test("keyboard camera control on the focused viewport updates the shared link", async ({
  page,
}) => {
  await open(page);
  await expect(page).toHaveURL(/cam=/);
  const before = new URL(page.url()).searchParams.get("cam");
  await page.locator("canvas").focus();
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cam"), { timeout: 5000 })
    .not.toBe(before);
});

test("a deep-linked camera pose is restored", async ({ page }) => {
  await open(page, "&cam=0.4,0.9,0.6,0,0.4,0");
  await expect.poll(() => new URL(page.url()).searchParams.get("cam")).toBe("0.4,0.9,0.6,0,0.4,0");
});

test("help dialog opens with ? and closes with Escape", async ({ page }) => {
  await open(page);
  await page.locator("body").press("?");
  const dialog = page.getByRole("dialog", { name: "Help" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Dorsal");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

for (const [label, size] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test(`help: an About tab at the top shows the review notice without scrolling (${label}, owner review 12)`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await open(page);
    await page.locator("body").press("?");
    const dialog = page.getByRole("dialog", { name: "Help" });
    await expect(dialog).toBeVisible();
    const about = dialog.getByRole("tab", { name: "About" });
    await expect(about).toBeInViewport();
    await about.click();
    const notice = dialog.getByTestId("about-notice");
    await expect(notice).toContainText("not medical advice");
    await expect(notice).toBeInViewport();
  });
}

test("onboarding shows once and stays dismissed", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("onboarding")).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
});

test("hovering a structure shows its name after a short delay (FR-SEL-02)", async ({ page }) => {
  await open(page);
  const box = (await page.locator("canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 30);
  await expect(page.getByTestId("hover-tooltip")).toHaveText("Core block");
  await page.mouse.move(box.x + 10, box.y + 10);
  await expect(page.getByTestId("hover-tooltip")).toHaveCount(0);
});

test("view cube: the face toward the viewer is the one on top, also in WebKit (owner review 11)", async ({
  page,
}) => {
  await open(page);
  const cube = page.getByRole("group", { name: "Orientation cube" });
  await expect(cube).toBeVisible();
  // WebKit flattened the 3D cube and drew the back face, mirrored, over the front one.
  const top = await cube.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.x + r.width / 2,
      r.y + r.height / 2,
    ) as HTMLElement | null;
    const face = hit?.closest("[data-axis]") as HTMLElement | null;
    return face
      ? { facing: face.dataset.facing ?? null, visibility: getComputedStyle(face).visibility }
      : null;
  });
  expect(top).toEqual({ facing: "true", visibility: "visible" });
  // Faces turned away are not drawn.
  const hidden = await cube
    .locator("[data-axis]")
    .evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility === "hidden").length);
  expect(hidden).toBeGreaterThanOrEqual(2);
});
