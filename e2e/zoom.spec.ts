import { expect, test, type Page } from "@playwright/test";

/**
 * Zoom toward the pointer (owner review 12), on the fixture species so it runs in CI: the point
 * under the pointer (or between two fingers) stays there, rotating then turns around it, empty
 * space never sends the camera away, and zooming out brings the whole scene back.
 */

type V3 = [number, number, number];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function open(page: Page) {
  await page.goto("/?sp=fixture-species&perf=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 20_000 });
  await settled(page);
  // The first view is in the shared link (written shortly after the camera stops).
  await expect(page).toHaveURL(/cam=/);
}

async function settled(page: Page) {
  await expect(page.locator("main[data-settled='true']")).toBeVisible({ timeout: 30_000 });
}

/** The drawn surface point under a screen point (the app's own picking path), or null. */
function surfaceAt(page: Page, x: number, y: number): Promise<V3 | null> {
  return page.evaluate(
    ([px, py]) => {
      const probe = (
        window as unknown as {
          __zoatomyPickAll: (
            x: number,
            y: number,
          ) => { picked: string | null; hits: { id: string; point: V3 }[] };
        }
      ).__zoatomyPickAll(px!, py!);
      const hit = probe.hits.find((h) => h.id === probe.picked);
      return probe.picked && hit ? hit.point : null;
    },
    [x, y],
  );
}

/** The camera pose the app last published (what the shared link gets, a moment later). */
function pose(page: Page): Promise<{ position: V3; target: V3 }> {
  return page.evaluate(() =>
    (
      window as unknown as { __zoatomyCamera: () => { position: V3; target: V3 } }
    ).__zoatomyCamera(),
  );
}

/** A screen point on a structure, away from the middle of the view. */
async function offCentreHit(page: Page) {
  const box = (await page.locator("canvas").boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  for (const [dx, dy] of [
    [-90, -60],
    [90, -60],
    [-90, 40],
    [90, 40],
    [-60, 0],
    [60, 0],
    [0, -80],
    [0, 60],
  ] as const) {
    const point = await surfaceAt(page, cx + dx, cy + dy);
    if (point) return { x: cx + dx, y: cy + dy, point, box };
  }
  throw new Error("No structure found off the middle of the view");
}

/** After the scene settles: the published pose, which must differ from `before`. */
async function nextPose(page: Page, before: { position: V3; target: V3 }) {
  await settled(page);
  const now = await pose(page);
  expect(JSON.stringify(now)).not.toBe(JSON.stringify(before));
  return now;
}

test("wheel: the point under the pointer stays under it; rotating turns around it", async ({
  page,
}) => {
  await open(page);
  const start = await pose(page);
  const { x, y, point } = await offCentreHit(page);
  await page.mouse.move(x, y);
  const camBefore = await pose(page);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200);
  await settled(page);
  const zoomed = await nextPose(page, camBefore);
  // Closer to the point...
  expect(dist(zoomed.position, point)).toBeLessThan(dist(start.position, point) * 0.7);
  // ...which is still under the pointer.
  const after = await surfaceAt(page, x, y);
  expect(after).not.toBeNull();
  expect(dist(after!, point)).toBeLessThan(dist(zoomed.position, point) * 0.03);

  // Rotate by dragging: the zoomed point is the centre of rotation, so it stays where it was on
  // screen (no jump when the rotation starts, no swing around the middle of the body).
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y, { steps: 5 });
  await page.mouse.up();
  await settled(page);
  const rotated = await surfaceAt(page, x, y);
  expect(rotated).not.toBeNull();
  expect(dist(rotated!, point)).toBeLessThan(dist(zoomed.position, point) * 0.08);
});

test("wheel over empty space doesn't send the camera away; zooming out brings the whole scene back", async ({
  page,
}) => {
  await open(page);
  const start = await pose(page);
  const startDist = dist(start.position, start.target);
  const box = (await page.locator("canvas").boundingBox())!;
  const corner = { x: box.x + 15, y: box.y + box.height - 15 };
  expect(await surfaceAt(page, corner.x, corner.y)).toBeNull();
  await page.mouse.move(corner.x, corner.y);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -300);
  await settled(page);
  const zin = await nextPose(page, start);
  // Nearer, and still by the scene: within its framing distance of where the view started.
  expect(dist(zin.position, start.target)).toBeLessThan(startDist);
  // All the way out: the scene's centre is back on the view axis.
  const camBefore = await pose(page);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 400);
  await settled(page);
  const out = await nextPose(page, camBefore);
  const axis = [0, 1, 2].map((i) => out.target[i]! - out.position[i]!) as V3;
  const len = Math.hypot(...axis);
  const toCentre = [0, 1, 2].map((i) => start.target[i]! - out.position[i]!) as V3;
  const along = (axis[0] * toCentre[0] + axis[1] * toCentre[1] + axis[2] * toCentre[2]) / len;
  const off = Math.sqrt(Math.max(0, Math.hypot(...toCentre) ** 2 - along ** 2));
  expect(dist(out.position, start.target)).toBeGreaterThan(startDist * 2);
  expect(off).toBeLessThan(startDist * 0.05);
});

test("keyboard + zooms toward the middle of the view, not the pointer", async ({ page }) => {
  await open(page);
  const start = await pose(page);
  const { x, y } = await offCentreHit(page);
  await page.mouse.move(x, y);
  await page.locator("canvas").focus();
  await page.keyboard.press("+");
  await settled(page);
  const after = await nextPose(page, start);
  // Same view axis (target and direction unchanged), only nearer.
  expect(dist(after.target, start.target)).toBeLessThan(
    1e-3 + dist(start.position, start.target) * 0.01,
  );
  expect(dist(after.position, after.target)).toBeLessThan(dist(start.position, start.target));
});

test("touch: pinching zooms toward the point between the fingers; moving them pans", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Two-finger touch is sent through Chromium's DevTools protocol",
  );
  await open(page);
  const start = await pose(page);
  const { x, y, point } = await offCentreHit(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, pts: [number, number][]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })),
    });
  // Pinch out around (x, y).
  await touch("touchStart", [
    [x - 30, y],
    [x + 30, y],
  ]);
  for (let i = 1; i <= 8; i++)
    await touch("touchMove", [
      [x - 30 - i * 8, y],
      [x + 30 + i * 8, y],
    ]);
  await touch("touchEnd", []);
  await settled(page);
  const zoomed = await nextPose(page, start);
  expect(dist(zoomed.position, point)).toBeLessThan(dist(start.position, point) * 0.7);
  const under = await surfaceAt(page, x, y);
  expect(under).not.toBeNull();
  expect(dist(under!, point)).toBeLessThan(dist(zoomed.position, point) * 0.03);
  // Two fingers moving together pan: the point follows them.
  const camBefore = await pose(page);
  await touch("touchStart", [
    [x - 40, y],
    [x + 40, y],
  ]);
  for (let i = 1; i <= 6; i++)
    await touch("touchMove", [
      [x - 40 + i * 10, y + i * 5],
      [x + 40 + i * 10, y + i * 5],
    ]);
  await touch("touchEnd", []);
  await settled(page);
  const panned = await nextPose(page, camBefore);
  const moved = await surfaceAt(page, x + 60, y + 30);
  expect(moved).not.toBeNull();
  expect(dist(moved!, under!)).toBeLessThan(dist(panned.position, under!) * 0.03);
});
