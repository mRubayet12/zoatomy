import { expect, test } from "@playwright/test";

/** What a first visit and a sharing preview see (owner review 10, launch checks). */
test("page title, description, icons and sharing preview", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Zoatomy: interactive 3D anatomy atlas");
  const meta = (sel: string) => page.locator(sel).first().getAttribute("content");
  expect(await meta("meta[name='description']")).toMatch(/3D atlas of adult human anatomy/);
  expect(await meta("meta[property='og:title']")).toBe("Zoatomy: interactive 3D anatomy atlas");
  expect(await meta("meta[property='og:image']")).toMatch(/og-image\.jpg$/);
  expect(await meta("meta[name='twitter:card']")).toBe("summary_large_image");
  for (const f of [
    "og-image.jpg",
    "favicon.svg",
    "apple-touch-icon.png",
    "404.html",
    "third-party-notices.txt",
  ])
    expect((await request.get(`/${f}`)).status(), f).toBe(200);
});

test("a browser without WebGL 2 gets a clear message, not a broken canvas", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      if (type === "webgl2") return null;
      return (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto("/?sp=fixture-species");
  await expect(page.getByText(/does not support WebGL 2/)).toBeVisible({ timeout: 20_000 });
});

test("when the atlas can't load, the page says so and offers a retry", async ({ page }) => {
  let fail = true;
  await page.route("**/generated/species-index.json", (route) =>
    fail ? route.abort() : route.continue(),
  );
  await page.goto("/?sp=fixture-species");
  await expect(page.getByText("The atlas could not be loaded.")).toBeVisible({ timeout: 20_000 });
  fail = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
});
