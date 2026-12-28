import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/** The human skeleton (imported from Z-Anatomy) loads by default and is navigable. */
// These scenes load several systems on software WebGL; with parallel workers they need more time.
test.describe.configure({ timeout: 120_000 });
test.use({ actionTimeout: 30_000 });

test.beforeEach(async ({ request }) => {
  const res = await request.get("/generated/species-index.json");
  const index = res.ok() ? ((await res.json()) as { species: { id: string }[] }) : { species: [] };
  test.skip(
    !index.species.some((s) => s.id === "homo-sapiens"),
    "Human content not built (needs `pnpm assets:import`).",
  );
});

/** Nothing on screen moves: camera, exploded view, label layout (owner review 12). */
async function settled(page: Page) {
  await expect(page.locator("main[data-settled='true']")).toBeVisible({ timeout: 30_000 });
}

test("toes are named as toes; the old Z-Anatomy name still finds them (owner, 2026-12-24)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("combobox").fill("proximal phalanx of first finger of foot");
  await page
    .getByRole("option", { name: /Proximal phalanx of great toe \(left\)/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Proximal phalanx of great toe (left)");
  await expect(page.locator("[lang='la']")).toHaveText(/Phalanx proximalis pedis$/);
});

test("intervertebral discs: in the skeleton, searchable, TA2 Latin with the level (owner review 7)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("combobox").fill("intervertebral disc L4");
  await page
    .getByRole("option", { name: /Intervertebral disc L4–L5/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Intervertebral disc L4–L5");
  await expect(page.locator("[lang='la']")).toHaveText(/Discus intervertebralis \(L4–L5\)$/);
  await expect(page.locator("article[aria-labelledby='info-title']")).toContainText(
    "Skeletal system",
  );
  // Latin search finds them too; there are 23 (C2–C3 to L5–S1; none between atlas and axis).
  await page.getByRole("combobox").fill("discus intervertebralis");
  await expect(page.getByRole("option", { name: /Intervertebral disc/ }).first()).toBeVisible();
});

test("joint parts: menisci with the skeleton; ligaments and capsules are their own toggles, loaded when shown (owner review 8)", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (r) => {
    if (/(ligaments|joint-capsules)\.joints/.test(r.url())) requested.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  // Menisci come with the skeleton, with their TA2 Latin names.
  await page.getByRole("combobox").fill("medial meniscus");
  await page
    .getByRole("option", { name: /Medial meniscus \(left\)/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Medial meniscus (left)");
  await expect(page.locator("[lang='la']")).toHaveText(/Meniscus medialis$/);
  await expect(page.locator("article[aria-labelledby='info-title']")).toContainText(
    "Skeletal system",
  );
  // Ligaments and capsules: listed as systems, off by default, nothing downloaded yet.
  const list = page.getByTestId("system-list");
  await expect(list).toContainText("Ligaments");
  await expect(list).toContainText("Joint capsules");
  expect(requested).toEqual([]);
  // Turning ligaments on loads only their chunk.
  await list.getByText("Ligaments", { exact: true }).click();
  await expect.poll(() => requested.length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(requested.every((u) => u.includes("ligaments."))).toBe(true);
  // A ligament is searchable by its Latin name and named from TA2.
  await page.getByRole("combobox").fill("ligamentum cruciatum anterius");
  await page
    .getByRole("option", { name: /Anterior cruciate ligament/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText(/^Anterior cruciate ligament/);
});

test("human skeleton loads, selects and shows names from the catalog", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("system-list")).toContainText("Skeletal system");
  // Our own tree (owner review 10): the skeleton's body regions, no source headings.
  await page.getByRole("tree").getByText("Lower limb", { exact: true }).first().click();
  await expect(page.getByTestId("info-title")).toHaveText("Lower limb");
  await expect(
    page.getByRole("tree").getByText("Bones of lower limb", { exact: true }),
  ).toHaveCount(0);
  await page.goto("/?sel=hs.bone.femur.l");
  await expect(page.getByTestId("info-title")).toHaveText("Femur (left)");
  await expect(page.locator("[lang='la']")).toHaveText(/Os femoris$/);
  await expect(page.getByText("Left", { exact: true })).toBeVisible();
});

test("muscles load only when shown, without moving the camera (FR-SYS-03, FR-SYS-07)", async ({
  page,
}) => {
  const camera = "&cam=0.4,0.9,0.6,0,0.4,0";
  await page.goto(`/?v=1${camera}`);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  const structures = () => page.evaluate(() => window.__zoatomyPerf?.stats?.structures ?? 0);
  // Default scene: skeleton only; no muscle chunk was requested.
  const before = await structures();
  const requested: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("muscular.")) requested.push(r.url());
  });
  // The URL is written debounced; wait until it carries the camera before taking it as the baseline.
  await expect(page).toHaveURL(/cam=/, { timeout: 20_000 });
  const urlBefore = new URL(page.url()).searchParams.get("cam");

  await page.getByTestId("system-list").getByText("Muscular system").click();
  await expect.poll(structures, { timeout: 30_000 }).toBeGreaterThan(before + 500);
  expect(requested.length).toBeGreaterThan(0);
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible();
  // The camera is unchanged by the toggle.
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cam"), { timeout: 20_000 })
    .toBe(urlBefore);

  // A muscle is selectable and named from the catalog.
  await page.goto("/?sel=hs.muscle.long-head-of-biceps-brachii.l");
  await expect(page.getByTestId("info-title")).toHaveText("Long head of biceps brachii (left)");
});

test("our own tree: system, then body region, then structure; the sidebar widens (owner review 10)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?sys=skeletal,muscular");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  const row = page.locator("[role='treeitem'][data-structure-id='hs.tree.muscular.upper-limb']");
  // The tree is virtualized: scroll it until the row is rendered.
  const tree = page.getByRole("tree");
  await expect(tree).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    if (await row.count()) return;
    await tree.hover();
    await page.mouse.wheel(0, 240);
    expect(await row.count()).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
  await expect(row).toContainText("Upper limb", { timeout: 30_000 });
  await expect(row).toHaveAttribute("aria-label", "Upper limb");
  await row.click();
  await expect(page.getByTestId("info-title")).toHaveText("Upper limb");
  // No source heading (Z-Anatomy's TA2-shaped groups) is in the tree.
  await expect(
    page.locator("[role='treeitem'][data-structure-id='hs.group.muscular-system-of-upper-limb']"),
  ).toHaveCount(0);

  // The sidebar can be widened with the info panel open on a 1440 px window.
  const sidebar = page.getByRole("separator").first();
  const before = Number(await sidebar.getAttribute("aria-valuenow"));
  await sidebar.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect
    .poll(async () => Number(await sidebar.getAttribute("aria-valuenow")))
    .toBeGreaterThan(before + 100);
});

test("presets, system opacity and X-ray (FR-SYS-04, FR-SYS-08, FR-EXP-05)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("presets-trigger").click();
  await page.getByRole("menuitem", { name: "Skeleton through translucent muscles" }).click();
  await expect(page).toHaveURL(/sys=skeletal,muscular:0\.45/, { timeout: 30_000 });
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  // The muscular slider reflects the preset and moves with the keyboard (5 % steps).
  const thumb = page.getByRole("slider", { name: "Opacity of Muscular system" });
  await expect(thumb).toHaveAttribute("aria-valuenow", "45", { timeout: 30_000 });
  await thumb.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/muscular:0\.5/, { timeout: 30_000 });
  // X-ray toggles from the keyboard and is kept in the link.
  await page.locator("canvas").focus();
  await page.keyboard.press("x");
  await expect(page.getByRole("button", { name: /X-ray/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/xr=1/, { timeout: 30_000 });
  await page.reload();
  await expect(page.getByRole("button", { name: /X-ray/ })).toHaveAttribute("aria-pressed", "true");
});

test("the continuous skin loads on demand and is selectable (ADR 0012)", async ({ page }) => {
  await page.goto("/?sel=hs.skin");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Skin");
  await expect(page.getByTestId("system-list")).toContainText("Integumentary system");
});

test("the cardiovascular system loads on demand (heart and vessels)", async ({ page }) => {
  await page.goto("/?sel=hs.heart.left-ventricle");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Left ventricle");
  await expect(page.locator("[lang='la']")).toHaveText(/Ventriculus sinister$/);
  await page.goto("/?sel=hs.artery.ascending-aorta");
  await expect(page.getByTestId("info-title")).toHaveText("Ascending aorta");
});

test("the nervous system loads on demand, with the HuBMAP/Allen brain (D-10)", async ({ page }) => {
  await page.goto("/?sel=hs.nerve.sciatic.l");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Sciatic nerve (left)");
  await expect(page.getByTestId("system-list")).toContainText("Nervous system");
  // The brain comes from HuBMAP (Z-Anatomy's brain stays excluded) and is searchable.
  await page.getByRole("combobox").fill("head of caudate");
  await page
    .getByRole("option", { name: /Head of caudate/ })
    .first()
    .click();
  // Paired brain regions say their side (owner, 2026-12-24); both sides are found.
  await expect(page.getByTestId("info-title")).toHaveText(/^Head of caudate \((left|right)\)$/);
  await page.getByRole("combobox").fill("head of caudate");
  await expect(page.getByRole("option", { name: /Head of caudate \(left\)/ })).toHaveCount(1);
  await expect(page.getByRole("option", { name: /Head of caudate \(right\)/ })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("review-notice")).toBeVisible();
});

test("the urinary system loads on demand, with the HuBMAP kidney (D-10, ADR 0022)", async ({
  page,
}) => {
  await page.goto("/?sel=hs.urinary.ureter.l");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Ureter (left)");
  await expect(page.getByTestId("system-list")).toContainText("Urinary system");
  // Z-Anatomy's kidney stays excluded (CC BY-NC); the HuBMAP one is searchable.
  await page.getByRole("combobox").fill("kidney capsule");
  await page
    .getByRole("option", { name: /Kidney capsule/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText(/Kidney capsule/);
  await expect(page.getByTestId("review-notice")).toBeVisible();
});

test("the intrarenal vessels are left out: not searchable, old links say so, the kidney has a note (owner review 12)", async ({
  page,
}) => {
  await page.goto("/?sel=hs.artery.intrarenal-arteries-of-left-kidney");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("status")).toContainText("no longer exist");
  await page.getByRole("combobox").fill("intrarenal");
  await expect(page.getByText(/No results for/)).toBeVisible();
  await page.goto("/?sel=hs.group.kidney.l");
  await expect(page.getByTestId("info-title")).toHaveText("Left kidney", { timeout: 60_000 });
  await expect(page.getByTestId("info-notes")).toContainText(
    "The arteries and veins inside the kidney are not shown.",
  );
});

test("the respiratory system loads on demand, with segmental bronchi (ADR 0023)", async ({
  page,
}) => {
  await page.goto("/?sel=hs.lung.middle-lobe-of-right-lung");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Middle lobe of right lung");
  await expect(page.locator("[lang='la']")).toHaveText(/Lobus medius pulmonis dextri$/);
  await expect(page.getByTestId("system-list")).toContainText("Respiratory system");
  await page.getByRole("combobox").fill("apical segmental bronchus");
  await page
    .getByRole("option", { name: /Apical segmental bronchus of right lung/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText(/\(BI\)/);
  // The pleura starts hidden (it wraps the lungs) and can be shown in one click.
  await page.goto("/?sel=hs.pleura");
  await expect(page.getByText("This structure is hidden.")).toBeVisible({ timeout: 60_000 });
});

test("the digestive system: named regions and notes (ADR 0024)", async ({ page }) => {
  await page.goto("/?sel=hs.canal.right-colic-flexure");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Right colic flexure");
  // A region names the meshes it is part of and carries its note.
  const panel = page.locator("article[aria-labelledby='info-title']");
  await expect(panel.getByRole("button", { name: "Ascending colon" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Transverse colon" })).toBeVisible();
  await expect(page.getByTestId("info-notes")).toContainText("no 3D model of its own");
  // Found by its synonym.
  await page.getByRole("combobox").fill("splenic flexure");
  await page
    .getByRole("option", { name: /Left colic flexure/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Left colic flexure");
  // The rectum (Z-Anatomy's "Sigmoid colon" mesh) and the sigmoid colon split at the pelvic brim.
  await page.goto("/?sel=hs.canal.rectum");
  await expect(page.getByTestId("info-title")).toHaveText("Rectum", { timeout: 60_000 });
  await expect(page.getByTestId("info-notes")).toContainText('labels this mesh "Sigmoid colon"');
  await page.goto("/?sel=hs.canal.sigmoid-colon");
  await expect(page.getByTestId("info-title")).toHaveText("Sigmoid colon", { timeout: 60_000 });
  await expect(page.getByTestId("info-notes")).toContainText("pelvic brim");
  // The approximate jejunum–ileum boundary is stated.
  await page.goto("/?sel=hs.canal.ileum");
  await expect(page.getByTestId("info-notes")).toContainText("approximate", { timeout: 60_000 });
});

test("stomach mucosa: searchable, selectable, with its cutaway note; brainstem notes", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?perf=1&sys=digestive");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  // Found by name and by its Latin (TA2) name.
  await page.getByRole("combobox").fill("tunica mucosa gastris");
  await page
    .getByRole("option", { name: /Mucosa of stomach/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Mucosa of stomach");
  await expect(page.getByTestId("info-notes")).toContainText("cutaway window");
  // Selectable in 3D: from the front with the liver hidden (H), some point of the window picks it.
  await page.goto("/?perf=1&sys=digestive&sel=hs.liver&cam=0.038,1.166,0.42,0.038,1.166,0.036");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  await page.locator("canvas").focus();
  await page.keyboard.press("h");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__zoatomyPerf?.bvhReadyAt !== undefined, null, {
    timeout: 60_000,
  });
  const box = (await page.locator("canvas").boundingBox())!;
  let hit: { x: number; y: number } | null = null;
  for (let fy = 0.3; fy < 0.8 && !hit; fy += 0.04)
    for (let fx = 0.3; fx < 0.9 && !hit; fx += 0.04) {
      const x = box.x + box.width * fx;
      const y = box.y + box.height * fy;
      const r = await page.evaluate(([px, py]) => window.__zoatomyPickAll!(px!, py!), [x, y]);
      if (r.picked === "hs.canal.mucosa-of-stomach") hit = { x, y };
    }
  expect(hit).not.toBeNull();
  await page.mouse.click(hit!.x, hit!.y);
  await expect(page.getByTestId("info-title")).toHaveText("Mucosa of stomach");
  await page.goto("/?sel=hs.canal.stomach");
  await expect(page.getByTestId("info-notes")).toContainText("not a natural opening", {
    timeout: 60_000,
  });
  // The medulla and the cord say the gap between them is a limit of the models.
  await page.goto("/?sel=hs.brain.tegmentum-of-medulla-oblongata.l");
  await expect(page.getByTestId("info-notes")).toContainText("do not line up exactly", {
    timeout: 60_000,
  });
  await page.goto("/?sel=hs.cns.white-matter-of-spinal-cord");
  await expect(page.getByTestId("info-notes")).toContainText("foramen magnum", {
    timeout: 60_000,
  });
});

test("male reproductive system: loads, searchable, shares the urethra; the body is stated", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/?sys=reproductive");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  await expect(page.getByRole("checkbox", { name: "Reproductive system" })).toBeChecked();
  // TA2 calls it the seminal gland; the older name finds it too.
  await page.getByRole("combobox").fill("seminal vesicle");
  await page
    .getByRole("option", { name: /Seminal gland \(left\)/ })
    .first()
    .click();
  await expect(page.getByTestId("info-title")).toHaveText("Seminal gland (left)");
  // The male urethra belongs to both systems instead of being duplicated.
  await page.goto("/?sel=hs.urinary.prostatic-urethra");
  const panel = page.locator("article[aria-labelledby='info-title']");
  await expect(panel).toContainText("Urinary system", { timeout: 60_000 });
  await expect(panel).toContainText("Reproductive system");
  // The spongy urethra (Z-Anatomy) joins HuBMAP's membranous part; both say so (owner, 2026-12-24).
  for (const id of ["hs.genital.spongy-urethra", "hs.urinary.membranous-part-of-male-urethra"]) {
    await page.goto(`/?sel=${id}`);
    await expect(panel).toContainText("Urinary system", { timeout: 60_000 });
    await expect(panel).toContainText("Reproductive system");
    await expect(page.getByTestId("info-notes")).toContainText("different source models");
  }
  // Z-Anatomy's ductus deferens on both sides; the gap to the gland is stated (owner, 2026-12-24).
  await page.goto("/?sel=hs.duct.ductus-deferens.l");
  await expect(page.getByTestId("info-notes")).toContainText("20 mm short", { timeout: 60_000 });
  // Help states that the body is an adult male.
  await page.getByRole("button", { name: "Keyboard and mouse help" }).click();
  await page.getByRole("tab", { name: "About" }).click();
  await expect(page.getByTestId("help-model")).toContainText("adult male");
});

test("endocrine system: glands load; shared structures carry a second system", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?sys=endocrine&sel=hs.gland.thyroid-gland");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-title")).toHaveText("Thyroid gland", { timeout: 60_000 });
  await expect(page.getByRole("checkbox", { name: "Endocrine system" })).toBeChecked();
  const panel = page.locator("article[aria-labelledby='info-title']");
  // Shared structures: one structure, two systems.
  for (const [id, other] of [
    ["hs.gland.pancreas", "Digestive system"],
    ["hs.brain.pineal-body.l", "Nervous system"],
  ] as const) {
    await page.goto(`/?sel=${id}`);
    await expect(panel).toContainText(other, { timeout: 60_000 });
    await expect(panel).toContainText("Endocrine system");
  }
  // The pineal body is not duplicated: search finds the HuBMAP one only.
  await page.getByRole("combobox").fill("pineal");
  await expect(page.getByRole("option", { name: /Pineal gland/ })).toHaveCount(0);
});

test("lymphatic system: nodes by region, vessels stated as a gap, thymus shared", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/?sys=lymphatic&sel=hs.sys.lymphatic");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("info-notes")).toContainText("thoracic duct", { timeout: 60_000 });
  await expect(page.getByRole("checkbox", { name: "Lymphatic system" })).toBeChecked();
  await page.goto("/?sel=hs.lymph.left-lobe-of-thymus");
  const panel = page.locator("article[aria-labelledby='info-title']");
  await expect(panel).toContainText("Lymphatic system", { timeout: 60_000 });
  await expect(panel).toContainText("Endocrine system");
});

test("hover, label and selection name the surface under the cursor (owner review 13)", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Instant camera moves (FR-CAM-08): the grid is sampled after focus has really finished, even on
  // a busy machine.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // ?perf=1 exposes window.__zoatomyPickAll: what the pick chooses, and an independent reference
  // (plain three.js raycasts, no BVH) of every structure along the ray, nearest first.
  await page.goto("/?perf=1&sys=skeletal,muscular&sel=hs.muscle.long-head-of-biceps-brachii.l");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
    timeout: 60_000,
  });
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  // Every loaded mesh has its picking BVH (the copies the fix added), so the BVH path is the one tested.
  await page.waitForFunction(() => window.__zoatomyPerf?.bvhReadyAt !== undefined, null, {
    timeout: 60_000,
  });
  const box = (await page.locator("canvas").boundingBox())!;
  // Agreement is checked at every sample; the grid is re-sampled (up to 5 s) until enough samples
  // land on the body, so a slow frame on a busy machine can't make the test pass vacuously.
  await expect
    .poll(
      async () => {
        let checked = 0;
        for (let fx = 0.15; fx < 0.9; fx += 0.12)
          for (let fy = 0.15; fy < 0.9; fy += 0.12) {
            const x = box.x + box.width * fx;
            const y = box.y + box.height * fy;
            const r = await page.evaluate(([px, py]) => window.__zoatomyPickAll!(px!, py!), [x, y]);
            expect(r.picked, `pick at (${fx.toFixed(2)}, ${fy.toFixed(2)})`).toBe(
              r.hits[0]?.id ?? null,
            );
            if (r.picked) checked++;
          }
        return checked;
      },
      { timeout: 5_000 },
    )
    .toBeGreaterThan(10);
  // Hover label, click selection and the pick agree at the same point.
  const x = box.x + box.width * 0.35;
  const y = box.y + box.height * 0.5;
  const r = await page.evaluate(([px, py]) => window.__zoatomyPickAll!(px!, py!), [x, y]);
  expect(r.picked).not.toBeNull();
  await page.mouse.move(x, y);
  await expect(page.getByTestId("hover-tooltip")).toBeVisible();
  const label = await page.getByTestId("hover-tooltip").innerText();
  await page.mouse.click(x, y);
  await expect(page.getByTestId("info-title")).toHaveText(label);
  await expect.poll(() => new URL(page.url()).searchParams.get("sel")).toBe(r.picked);
});

/**
 * Phase 4 wrap-up (owner, 2026-12-24): every system works through every way in. For one
 * structure per system: a deep link, the tree, search, hide (H), show all and isolate (I).
 * Then every preset applies without errors.
 */
function wrapUpCases() {
  const dir = path.join(process.cwd(), "apps/web/public/generated/species/homo-sapiens");
  if (!existsSync(dir)) return [];
  const file = readdirSync(dir).find((f) => /^catalog\..*\.json$/.test(f));
  if (!file) return [];
  const cat = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
    manifest: {
      systems: { id: string; name: { en: string }; defaultHiddenNodes?: string[] }[];
      presets: { id: string; label: { en: string } }[];
    };
    structures: {
      id: string;
      kind: string;
      systems: string[];
      meshStatus: string;
      names: { preferred: { en: string } };
    }[];
  };
  const hidden = new Set(cat.manifest.systems.flatMap((s) => s.defaultHiddenNodes ?? []));
  const names = new Map<string, number>();
  for (const s of cat.structures)
    names.set(s.names.preferred.en, (names.get(s.names.preferred.en) ?? 0) + 1);
  const systems = cat.manifest.systems.map((sys) => {
    const leaf = cat.structures.find(
      (s) =>
        s.meshStatus === "present" &&
        s.systems[0] === sys.id &&
        !hidden.has(s.id) &&
        names.get(s.names.preferred.en) === 1 &&
        !/[()]/.test(s.names.preferred.en.replace(/ \((left|right)\)$/, "")),
    )!;
    return { system: sys.id, systemName: sys.name.en, id: leaf.id, name: leaf.names.preferred.en };
  });
  return [{ systems, presets: cat.manifest.presets.map((p) => p.label.en) }];
}

for (const wrap of wrapUpCases()) {
  for (const c of wrap.systems) {
    test(`every system works: ${c.systemName} (${c.name})`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // Deep link (FR-EXP-10).
      await page.goto(`/?sel=${c.id}`);
      await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("info-title")).toHaveText(c.name, { timeout: 60_000 });
      await expect(page.getByRole("checkbox", { name: c.systemName })).toBeVisible();
      // The tree reveals the selection (FR-SEL-04).
      await expect(page.getByTestId("structure-tree")).toContainText(
        c.name.replace(/ \((left|right)\)$/, ""),
      );
      // Search (FR-SRCH-04) from an empty selection.
      await page.locator("canvas").focus();
      await page.keyboard.press("Escape");
      await page.getByRole("combobox").fill(c.name);
      await page
        .getByRole("option", {
          name: new RegExp(`^${c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        })
        .first()
        .click();
      await expect(page.getByTestId("info-title")).toHaveText(c.name);
      // Hide (H), show all (Shift+H), isolate (I) (FR-SEL-07/08/09).
      await page.locator("canvas").focus();
      await page.keyboard.press("h");
      await expect(page.getByText("This structure is hidden.")).toBeVisible();
      await page.keyboard.press("Shift+H");
      await expect(page.getByText("This structure is hidden.")).toHaveCount(0);
      // Showing it again re-renders the info panel; give the canvas the keyboard back first.
      await page.locator("canvas").focus();
      await page.keyboard.press("i");
      await expect(page).toHaveURL(/[?&]iso=1/, { timeout: 15_000 });
      expect(errors).toEqual([]);
    });
  }
  test("every preset applies without errors", async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
    for (const label of wrap.presets) {
      await page.getByRole("button", { name: "Presets" }).click();
      await page.getByRole("menuitem", { name: label, exact: true }).click();
      await settled(page);
    }
    expect(errors).toEqual([]);
  });
}

test("lymphatic system viewed alone: faint skeleton context that can be turned off", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/?sys=lymphatic");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  const toggle = page.getByTestId("context-toggle").getByRole("checkbox");
  await expect(toggle).toBeChecked();
  await expect(page.getByTestId("context-toggle")).toContainText("Skeletal system");
  // The skeleton system itself stays off; the context is not a system toggle.
  const skeletal = page
    .getByTestId("system-list")
    .getByRole("checkbox", { name: "Skeletal system" });
  await expect(skeletal).not.toBeChecked();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  // Showing the skeleton itself removes the offer.
  await skeletal.check({ force: true });
  await expect(page.getByTestId("context-toggle")).toHaveCount(0);
});

test("attributions page: from Help, generated from the registry, linkable, works on phones", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Keyboard and mouse help" }).click();
  await page.getByRole("tab", { name: "About" }).click();
  await page.getByTestId("help-attributions").click();
  const dialog = page.getByTestId("attributions");
  await expect(dialog).toBeVisible();
  // Every 3D source used by the built chunks, with its license; Z-Anatomy's adapted meshes BY-SA.
  await expect(page.getByTestId("attribution-asset")).toHaveCount(2);
  await expect(dialog).toContainText("Z-Anatomy");
  await expect(dialog).toContainText("HuBMAP");
  await expect(dialog).toContainText("CC BY-SA 4.0");
  await expect(dialog).toContainText("CC BY 4.0");
  await expect(dialog.getByRole("link", { name: /CC BY-SA 4\.0/ }).first()).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-sa/4.0/",
  );
  // Names and notes sources (TA2, Britannica 1911, …).
  await expect(page.getByTestId("attribution-sources")).toContainText("Terminologia Anatomica");
  // Internal checklist wording never reaches the public page (owner, 2026-12-24).
  await expect(dialog).not.toContainText("To verify");
  await expect(dialog).not.toContainText("checklist");
  // TA2 is cited the way FIPAT asks (owner review 7).
  await expect(page.getByTestId("attribution-citation").first()).toContainText(
    "FIPAT. Terminologia Anatomica. 2nd ed.",
  );
  await expect(page).toHaveURL(/#attributions$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // A link straight to the page, on a phone-sized screen: full screen, readable.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#attributions");
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(388);
  await expect(page.getByTestId("attribution-asset")).toHaveCount(2);
});

test("labels: off by default; L, click to select, follow hide and isolate, Latin, phone (ADR 0034)", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("label")).toHaveCount(0);
  await page.locator("canvas").focus();
  await page.keyboard.press("l");
  await expect(page.getByTestId("labels-toggle")).toHaveAttribute("aria-pressed", "true");
  const labels = page.getByRole("list", { name: "Labels" }).getByRole("button");
  await expect(labels.first()).toBeVisible({ timeout: 20_000 });
  expect(await labels.count()).toBeLessThanOrEqual(24);
  await expect(page).toHaveURL(/[?&]lb=1/);
  // Clicking a label selects its structure.
  const femur = page.getByTestId("label").filter({ hasText: /^Femur \(left\)$/ });
  await expect(femur).toBeVisible();
  await femur.click();
  await expect(page.getByTestId("info-title")).toHaveText("Femur (left)");
  // Latin names (Shift+L).
  await page.locator("canvas").focus();
  await page.keyboard.press("Shift+L");
  await expect(
    page
      .getByTestId("label")
      .filter({ hasText: /^Os femoris \((L|R)\)$/ })
      .first(),
  ).toBeVisible({
    timeout: 20_000,
  });
  await page.keyboard.press("Shift+L");
  // Hiding the selected structure removes its label.
  await page.locator("canvas").focus();
  await page.keyboard.press("h");
  await expect(page.getByTestId("label").filter({ hasText: /^Femur \(left\)$/ })).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.keyboard.press("Shift+H");
  // Isolating the selection leaves only its labels.
  await page.goto("/?lb=1&sel=hs.bone.femur.r&iso=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("label")).toHaveText(["Femur (right)"]);
  // Phones: at most 8, large enough to tap.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?lb=1");
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 60_000 });
  expect(await page.getByTestId("label").count()).toBeLessThanOrEqual(12);
  const box = (await page.getByTestId("label").first().boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(31.9); // 32 px touch target (sub-pixel rounding)
});

/** Leader lines and label boxes as drawn, for geometry checks. */
async function labelGeometry(page: Page) {
  return page.evaluate(() => {
    const lines = [
      ...document.querySelectorAll('[data-testid="labels"] svg line:nth-of-type(2)'),
    ].map((l) => ["x1", "y1", "x2", "y2"].map((a) => Number(l.getAttribute(a))));
    const root = document.querySelector('[data-testid="labels"]')!.getBoundingClientRect();
    const boxes = [...document.querySelectorAll('[data-testid="label"]')].map((b) => {
      const r = b.getBoundingClientRect();
      return {
        text: b.textContent ?? "",
        x: r.x - root.x,
        y: r.y - root.y,
        w: r.width,
        h: r.height,
      };
    });
    return { lines, boxes, width: root.width };
  });
}
const cross = (a: number[], b: number[]) => {
  const o = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  return (
    o(b[0]!, b[1]!, b[2]!, b[3]!, a[0]!, a[1]!) * o(b[0]!, b[1]!, b[2]!, b[3]!, a[2]!, a[3]!) < 0 &&
    o(a[0]!, a[1]!, a[2]!, a[3]!, b[0]!, b[1]!) * o(a[0]!, a[1]!, a[2]!, a[3]!, b[2]!, b[3]!) < 0
  );
};
const throughBox = (l: number[], b: { x: number; y: number; w: number; h: number }) => {
  const r = [b.x + 2, b.y + 2, b.x + b.w - 2, b.y + b.h - 2];
  const edges = [
    [r[0], r[1], r[2], r[1]],
    [r[2], r[1], r[2], r[3]],
    [r[2], r[3], r[0], r[3]],
    [r[0], r[3], r[0], r[1]],
  ] as number[][];
  return edges.some((e) => cross(l, e));
};

test("labels: same side as their structure, no crossing lines, hidden structures unlabelled", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/?lb=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 30_000 });
  await settled(page);
  const g = await labelGeometry(page);
  expect(g.boxes.length).toBeGreaterThan(4);
  // Anterior view: the subject's left is on the screen's right.
  for (const b of g.boxes) {
    if (b.text.endsWith("(left)")) expect(b.x + b.w / 2).toBeGreaterThan(g.width / 2);
    if (b.text.endsWith("(right)")) expect(b.x + b.w / 2).toBeLessThan(g.width / 2);
  }
  for (let i = 0; i < g.lines.length; i++)
    for (let j = 0; j < g.lines.length; j++) {
      if (i === j) continue;
      expect(cross(g.lines[i]!, g.lines[j]!), `lines ${i} and ${j} cross`).toBe(false);
      expect(
        throughBox(g.lines[i]!, g.boxes[j]!),
        `line ${i} passes behind label "${g.boxes[j]!.text}"`,
      ).toBe(false);
    }
  // Left/right pairs together or not at all; teeth as one label (owner review 7).
  const texts = g.boxes.map((b) => b.text);
  for (const t of texts) {
    const m = /^(.*) \((left|right)\)$/.exec(t);
    if (m)
      expect(texts, `${t} without its pair`).toContain(
        `${m[1]} (${m[2] === "left" ? "right" : "left"})`,
      );
  }
  expect(texts.filter((t) => /^Teeth \(/.test(t))).toHaveLength(0);
  // Phone, whole body: labels keep off the skeleton and pairs still come together.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?lb=1");
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 60_000 });
  await settled(page);
  const p = await labelGeometry(page);
  // Long names wrap before the side on phones (owner review 8): compare as one line.
  const pt = p.boxes.map((b) => b.text.replace(/\s+/g, " "));
  for (const t of pt) {
    const m = /^(.*) \((left|right)\)$/.exec(t);
    if (m)
      expect(pt, `${t} without its pair`).toContain(
        `${m[1]} (${m[2] === "left" ? "right" : "left"})`,
      );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Latin: a vertebra with only a generic TA2 term says which one; C7 is Vertebra prominens.
  await page.goto("/?lb=1&la=1&cam=-0.25,1.5,0.4,0,1.47,0");
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 60_000 });
  await expect(
    page
      .getByTestId("label")
      .filter({ hasText: /^Vertebra cervicalis \(C[345]\)$/ })
      .first(),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("label").filter({ hasText: /^Vertebra cervicalis$/ })).toHaveCount(
    0,
  );
  // A structure hidden behind another (the third cervical vertebra behind the jaw) gets no label.
  await page.goto(
    "/?lb=1&sel=hs.bone.frontal,hs.bone.occipital,hs.bone.parietal.l,hs.bone.parietal.r",
  );
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 30_000 });
  await settled(page);
  await expect(page.getByTestId("label").filter({ hasText: /^Vertebra C3$/ })).toHaveCount(0);
  await expect(page.getByTestId("label").filter({ hasText: /^Mandible$/ })).toHaveCount(1);
});

test("cross-section: C opens it, the handle works by keyboard, cut-away parts can't be clicked (ADR 0035)", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  const canvas = page.locator("canvas");
  const box = (await canvas.boundingBox())!;
  // A point on the subject's right (screen left in the anterior view) that hits a right-side bone.
  let point: { x: number; y: number } | null = null;
  for (const fx of [0.45, 0.44])
    for (const fy of [0.5, 0.6, 0.45]) {
      if (point) break;
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await settled(page);
      const title =
        (await page
          .getByTestId("info-title")
          .textContent()
          .catch(() => "")) ?? "";
      if (/\(right\)$/.test(title))
        point = { x: box.x + box.width * fx, y: box.y + box.height * fy };
      await canvas.focus();
      await page.keyboard.press("Escape");
    }
  expect(point, "a right-side bone under the probe points").not.toBeNull();
  // C opens the controls with the cut on; a sagittal cut keeps the subject's left half. Choosing a
  // direction frames the cut face (the camera moves; owner review 7).
  await canvas.focus();
  const camBefore = new URL(page.url()).searchParams.get("cam");
  await page.keyboard.press("c");
  await expect(page.getByTestId("cut-panel")).toBeVisible();
  await page.getByTestId("cut-sagittal").click();
  // Sagittal starts just off the midline (inside the falx there, owner review 8); "Midline" goes
  // to the exact midline and back to the start with the slider.
  await expect(page).toHaveURL(/[?&]cut=sagittal:0\.505/);
  await page.getByTestId("cut-midline").click();
  await expect(page).toHaveURL(/[?&]cut=sagittal:0\.5(&|$)/, { timeout: 20_000 });
  await expect(page.getByTestId("cut-midline")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("cut-position").fill("50.5");
  await expect(page).toHaveURL(/[?&]cut=sagittal:0\.505/, { timeout: 20_000 });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cam"), { timeout: 10_000 })
    .not.toBe(camBefore);
  // The note on what the sources lack; the panel collapses to its first rows.
  await expect(page.getByTestId("cut-note")).toContainText("no fat under the skin");
  await page.getByTestId("cut-collapse").click();
  await expect(page.getByTestId("cut-position")).toHaveCount(0);
  await page.getByTestId("cut-collapse").click();
  await expect(page.getByTestId("cut-position")).toBeVisible();
  await settled(page);
  await page.mouse.click(point!.x, point!.y);
  await settled(page);
  const after = page.getByTestId("info-title");
  const afterText = (await after.count()) ? ((await after.textContent()) ?? "") : "";
  expect(afterText).not.toMatch(/\(right\)$/);
  // The handle is a keyboard slider.
  const handle = page.getByTestId("cut-handle");
  await handle.focus();
  const before = Number(await handle.getAttribute("aria-valuenow"));
  await page.keyboard.press("ArrowUp");
  await expect(handle).toHaveAttribute("aria-valuenow", String(before + 1));
});

test("cross-section on a phone: the switch is in the More menu; the systems list says it scrolls", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?sys=skeletal,muscular,cardiovascular,nervous,respiratory,digestive");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.count()) await gotIt.click();
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByTestId("cut-toggle-menu").click();
  await expect(page.getByTestId("cut-panel")).toBeVisible();
  await expect(page.getByTestId("cut-systems-scroll")).toBeVisible({ timeout: 30_000 });
  // Collapsed, the panel is short: its first rows only.
  const tall = (await page.getByTestId("cut-panel").boundingBox())!.height;
  await page.getByTestId("cut-collapse").click();
  const short = (await page.getByTestId("cut-panel").boundingBox())!.height;
  expect(short).toBeLessThan(tall * 0.6);
});

test("exploded view: E opens it, picking follows the moved parts, one tool at a time (ADR 0038)", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/?perf=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  const canvas = page.locator("canvas");
  const box = (await canvas.boundingBox())!;
  const pickAt = (fx: number, fy: number) =>
    page.evaluate(
      ([x, y]) =>
        (
          window as unknown as {
            __zoatomyPickAll: (x: number, y: number) => { hits: { id: string }[] };
          }
        ).__zoatomyPickAll(x!, y!).hits[0]?.id ?? null,
      [box.x + box.width * fx, box.y + box.height * fy],
    );
  // A point on the skeleton at rest (top down the midline: the skull).
  await settled(page);
  let point: [number, number] | null = null;
  for (let fy = 0.1; fy < 0.6 && !point; fy += 0.03) if (await pickAt(0.5, fy)) point = [0.5, fy];
  expect(point).not.toBeNull();
  const before = await pickAt(...point!);
  await canvas.focus();
  await page.keyboard.press("e");
  await expect(page.getByTestId("explode-panel")).toBeVisible();
  await expect(page.getByTestId("explode-note")).toContainText("one at a time");
  await page.getByTestId("explode-amount").fill("100");
  await settled(page);
  // The structures moved: picking at the same point finds something else (or nothing).
  expect(await pickAt(...point!)).not.toBe(before);
  // Reversible: reset brings every part back.
  await page.getByTestId("explode-reset").click();
  // The parts come back, then the camera returns to the view from before (owner review 8).
  await expect.poll(() => pickAt(...point!), { timeout: 20_000 }).toBe(before);
  // One tool at a time: turning the cross-section on closes the exploded view (and back).
  await page.getByTestId("explode-amount").fill("60");
  await canvas.focus();
  await page.keyboard.press("c");
  await expect(page.getByTestId("explode-panel")).toHaveCount(0);
  await expect(page.getByTestId("cut-panel")).toBeVisible();
  await canvas.focus();
  await page.keyboard.press("e");
  await expect(page.getByTestId("explode-panel")).toBeVisible();
  await expect(page.getByTestId("cut-panel")).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]cut=/);
});

test("exploded view on a phone: in the More menu", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.count()) await gotIt.click();
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByTestId("explode-toggle-menu").click();
  await expect(page.getByTestId("explode-panel")).toBeVisible();
  // The panel collapses to its first rows (owner review 8).
  await page.getByTestId("explode-collapse").click();
  await expect(page.getByTestId("explode-reset")).toHaveCount(0);
  await expect(page.getByTestId("explode-amount")).toBeVisible();
});

test("exploded view: amount and scope are in shared links (owner review 8)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?sel=hs.bone.capitate.l");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await page.locator("canvas").focus();
  await page.keyboard.press("e");
  await page.getByTestId("explode-scope-selection").click();
  await page.getByTestId("explode-amount").fill("70");
  await expect(page).toHaveURL(/[?&]ex=70:s(&|$)/);
  // Opening the link restores it.
  await page.goto(new URL(page.url()).search ? page.url() : "/");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("explode-panel")).toBeVisible();
  await expect(page.getByTestId("explode-amount")).toHaveValue("70");
  await expect(page.getByTestId("explode-scope-selection")).toHaveAttribute("aria-checked", "true");
});

test("behind opaque skin the head isn't drawn; it is again when the skin is see-through or cut, or when selected (owner review 9)", async ({
  page,
}) => {
  const drawn = async (id: string) =>
    page.evaluate(
      (x) =>
        (window as unknown as { __zoatomyDrawn: () => [string, boolean, number][] })
          .__zoatomyDrawn()
          .some(([d]) => d === x),
      id,
    );
  const ready = async () => {
    await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
    await page.waitForFunction(() => !document.querySelector("[data-loading='true']"), null, {
      timeout: 90_000,
    });
  };
  await page.goto("/?perf=1&sys=nervous,integumentary");
  await ready();
  // The facial nerve sits behind the slit in front of the ear; the eyeball stays.
  await expect.poll(() => drawn("hs.nerve.facial-nerve-vii.l"), { timeout: 30_000 }).toBe(false);
  expect(await drawn("hs.eye.cornea.l")).toBe(true);
  // The zonular fibres are hidden while the iris and sclera are drawn opaque.
  expect(await drawn("hs.eye.zonular-fibres.l")).toBe(false);
  // See-through skin: drawn again.
  await page.goto("/?perf=1&sys=nervous,integumentary:0.5");
  await ready();
  await expect.poll(() => drawn("hs.nerve.facial-nerve-vii.l"), { timeout: 30_000 }).toBe(true);
  // A cut: drawn again, and the fibres too.
  await page.goto("/?perf=1&sys=nervous,integumentary&cut=sagittal:0.5");
  await ready();
  await expect.poll(() => drawn("hs.nerve.facial-nerve-vii.l"), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => drawn("hs.eye.zonular-fibres.l"), { timeout: 30_000 }).toBe(true);
  // Selected (e.g. from search): drawn.
  await page.goto("/?perf=1&sys=nervous,integumentary&sel=hs.eye.zonular-fibres.l");
  await ready();
  await expect.poll(() => drawn("hs.eye.zonular-fibres.l"), { timeout: 30_000 }).toBe(true);
});

test("selection history (Alt+←/→), Ctrl/⌘+click adds to the selection, Alt+click selects the group (FR-REL-03, FR-SEL-06, FR-SEL-12)", async ({
  page,
}) => {
  await page.goto("/?perf=1&sys=skeletal&cam=0,1.0,3.2,0,1.0,0");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  const pickAt = async (x: number, y: number) =>
    page.evaluate(
      ([px, py]) =>
        (
          window as unknown as {
            __zoatomyPickAll: (x: number, y: number, fast: boolean) => { picked: string | null };
          }
        ).__zoatomyPickAll(px!, py!, true).picked,
      [x, y],
    );
  for (const name of ["Frontal bone", "Sacrum"]) {
    await page.getByRole("combobox").fill("");
    await page.getByRole("combobox").click();
    await page.getByRole("combobox").pressSequentially(name);
    await expect(page.getByRole("option").first()).toContainText(name);
    await page.getByRole("combobox").press("Enter");
    await expect(page.getByTestId("info-title")).toHaveText(name);
  }
  await page.locator("body").press("Alt+ArrowLeft");
  await expect(page.getByTestId("info-title")).toHaveText("Frontal bone");
  await page.locator("body").press("Alt+ArrowRight");
  await expect(page.getByTestId("info-title")).toHaveText("Sacrum");
  // A fresh, still view (the searches moved the camera), then find a pickable point on it.
  await page.goto("/?perf=1&sys=skeletal&cam=0,1.0,3.2,0,1.0,0");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 30_000 });
  await settled(page);
  const box = (await page.locator("canvas").boundingBox())!;
  let hit: { x: number; y: number; id: string } | null = null;
  for (let dy = -0.3; dy <= 0.3 && !hit; dy += 0.05) {
    const x = box.x + box.width / 2;
    const y = box.y + box.height * (0.5 + dy);
    const id = await pickAt(x, y);
    // A point well inside one structure (the same one a few pixels around), so the click can't
    // land on its neighbour (WebKit rounds pointer positions differently).
    if (!id) continue;
    const around = await Promise.all(
      [
        [-4, 0],
        [4, 0],
        [0, -4],
        [0, 4],
      ].map(([ox, oy]) => pickAt(x + ox!, y + oy!)),
    );
    if (around.every((a) => a === id)) hit = { x, y, id };
  }
  expect(hit).not.toBeNull();
  const sel = () => new URL(page.url()).searchParams.get("sel") ?? "";
  // Plain click: the structure.
  await page.mouse.click(hit!.x, hit!.y);
  await expect.poll(sel).toBe(hit!.id);
  // Clicks far enough apart not to count as a double-click (which focuses): a browser time,
  // not an app state.
  await page.waitForTimeout(700);
  // Alt+click: its parent group.
  const clickWith = async (key: string) => {
    await page.keyboard.down(key);
    await page.mouse.click(hit!.x, hit!.y);
    await page.keyboard.up(key);
  };
  await clickWith("Alt");
  await expect.poll(sel).not.toBe(hit!.id);
  const group = sel();
  expect(group.length).toBeGreaterThan(0);
  // Ctrl/⌘+click adds to the selection; again removes it.
  await page.waitForTimeout(700);
  await clickWith("ControlOrMeta");
  await expect.poll(sel).toBe(`${group},${hit!.id}`);
  await page.waitForTimeout(700);
  await clickWith("ControlOrMeta");
  await expect.poll(sel).toBe(group);
});

test("muscle relations from Z-Anatomy and an adapted description with its source (owner review 10)", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/?sys=skeletal,muscular,nervous&sel=hs.muscle.rectus-femoris.l");
  await expect(page.getByTestId("info-title")).toHaveText("Rectus femoris muscle (left)", {
    timeout: 60_000,
  });
  await expect(page.getByText("Innervated by", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Origin", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Femoral nerve (left)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hip bone (left)" })).toBeVisible();
  // A relation chip selects the related structure.
  await page.getByRole("button", { name: "Femoral nerve (left)" }).click();
  await expect(page.getByTestId("info-title")).toHaveText("Femoral nerve (left)", {
    timeout: 30_000,
  });
  // The nerve lists what it supplies, and its description (from its pair) credits Wikipedia.
  await expect(page.getByText("Innervates", { exact: true })).toBeVisible();
  await expect(page.getByTestId("description-credit")).toContainText("Wikipedia");
  await expect(page.getByTestId("description-credit")).toContainText("CC BY-SA 4.0");
});

test("phone labels: a left or right structure's label stays on its side of the body (owner review 11)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?lb=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("label").first()).toBeVisible({ timeout: 30_000 });
  await settled(page);
  // Front view, body in the middle: the subject's left is on the screen's right.
  const mid = 390 / 2;
  const boxes = await page.getByTestId("label").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent ?? "", x0: r.left, x1: r.right };
    }),
  );
  const sided = boxes.filter((b) => /\((left|right)\)$/.test(b.text.trim()));
  expect(sided.length).toBeGreaterThan(4);
  for (const b of sided) {
    if (/\(left\)$/.test(b.text.trim())) expect(b.x0, b.text).toBeGreaterThanOrEqual(mid - 2);
    else expect(b.x1, b.text).toBeLessThanOrEqual(mid + 2);
  }
});

test("tree: a cut-off name shows in full on hover and on keyboard focus (owner review 11)", async ({
  page,
}) => {
  await page.goto(
    "/?sys=skeletal,muscular&sel=hs.muscle.abdominal-part-of-pectoralis-major-muscle.l",
  );
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  // Brackets around a whole source name are dropped (owner review 12).
  const full = "Abdominal part of pectoralis major muscle (left)";
  const row = page.locator(
    "[role='treeitem'][data-structure-id='hs.muscle.abdominal-part-of-pectoralis-major-muscle.l']",
  );
  await expect(row).toBeVisible({ timeout: 30_000 });
  // Keyboard: the selected row is the active one when the tree has focus.
  await page.getByRole("tree").focus();
  await expect(page.getByTestId("tree-full-name")).toHaveText(full);
  await page.locator("canvas").focus();
  await expect(page.getByTestId("tree-full-name")).toHaveCount(0);
  // Pointer.
  await row.hover();
  await expect(page.getByTestId("tree-full-name")).toHaveText(full);
});

test("a muscle with reversed source attachments lists its bones under a neutral heading (owner review 11)", async ({
  page,
}) => {
  await page.goto("/?sys=skeletal,muscular&sel=hs.muscle.serratus-anterior.l");
  await expect(page.getByTestId("info-title")).toHaveText(/Serratus anterior/, { timeout: 60_000 });
  await expect(page.getByText("Attachments", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Scapula (left)" })).toBeVisible();
  await expect(page.getByText("Origin", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Insertion", { exact: true })).toHaveCount(0);
  // The plain notice instead of a "Draft" badge (owner review 11).
  await expect(page.getByTestId("review-notice")).toContainText("not medical advice");
});

test("serratus anterior: attachments in rib order; the left side's note on the ribs the source lacks (owner review 12)", async ({
  page,
}) => {
  await page.goto("/?sys=skeletal,muscular&sel=hs.muscle.serratus-anterior.l");
  await expect(page.getByTestId("info-title")).toHaveText(/Serratus anterior/, { timeout: 60_000 });
  await expect(page.getByTestId("info-notes")).toContainText(
    "no attachment areas for this muscle on the left second and ninth ribs",
  );
  const chips = page
    .getByRole("region", { name: /Related/ })
    .getByRole("button", { name: /rib \(left\)$/ });
  await expect(chips.first()).toBeVisible({ timeout: 30_000 });
  expect(await chips.allTextContents()).toEqual([
    "First rib (left)",
    "Third rib (left)",
    "Fourth rib (left)",
    "Fifth rib (left)",
    "Sixth rib (left)",
    "Seventh rib (left)",
    "Eighth rib (left)",
  ]);
});

test("notes come after the description; whole-name brackets are gone; ribs are in number order (owner review 12)", async ({
  page,
  request,
}) => {
  await page.goto("/?sys=cardiovascular&sel=hs.group.heart");
  await expect(page.getByTestId("info-title")).toHaveText("Heart", { timeout: 60_000 });
  await expect(page.getByTestId("description-credit")).toBeVisible({ timeout: 30_000 });
  const order = await page.getByTestId("info-panel").evaluate((panel) => {
    const credit = panel.querySelector("[data-testid='description-credit']")!;
    const notes = panel.querySelector("[data-testid='info-notes']")!;
    return credit.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order).toBeTruthy();
  // Brackets around a whole name are dropped; the old form still finds it.
  await page.getByRole("combobox").fill("(Accessory parotid gland)");
  await expect(page.getByRole("option").first()).toContainText("Accessory parotid gland");
  await expect(page.getByRole("option").filter({ hasText: /^\(/ })).toHaveCount(0);
  // The tree lists the ribs first to twelfth (from the compiled catalog).
  const index = (await (await request.get("/generated/species-index.json")).json()) as {
    species: { id: string; catalog: string }[];
  };
  const entry = index.species.find((x) => x.id === "homo-sapiens")!;
  const catalog = (await (await request.get(`/${entry.catalog}`)).json()) as {
    structures: { id: string; names: { preferred: { en: string } } }[];
    groupings: Record<string, { children: Record<string, string[]> }>;
  };
  const name = new Map(catalog.structures.map((x) => [x.id, x.names.preferred.en]));
  const siblings = Object.values(catalog.groupings["by-system"]!.children).find((ids) =>
    ids.includes("hs.bone.first-rib"),
  )!;
  const ribs = siblings.map((id) => name.get(id)!).filter((n) => /^\w+ rib$/.test(n));
  expect(ribs.slice(0, 4)).toEqual(["First rib", "Second rib", "Third rib", "Fourth rib"]);
  expect(ribs.at(-1)).toBe("Twelfth rib");
});

/** Zoom with the wheel on what the pointer is over (owner review 12): helpers. */
type V3 = [number, number, number];
const dist3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The camera pose the app last published (`?perf=1`); the shared link gets it a moment later. */
async function camOf(page: Page): Promise<{ position: V3; target: V3 }> {
  return page.evaluate(() =>
    (
      window as unknown as { __zoatomyCamera: () => { position: V3; target: V3 } }
    ).__zoatomyCamera(),
  );
}
async function pickAtPoint(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const r = (
        window as unknown as {
          __zoatomyPickAll: (
            x: number,
            y: number,
          ) => { picked: string | null; hits: { id: string; point: V3 }[] };
        }
      ).__zoatomyPickAll(px!, py!);
      const hit = r.hits.find((h) => h.id === r.picked);
      return r.picked && hit ? { id: r.picked, point: hit.point } : null;
    },
    [x, y],
  );
}
/** A screen point over a structure whose ID matches: one in-page scan, middle outward. */
async function findOnScreen(page: Page, match: RegExp) {
  const box = (await page.locator("canvas").boundingBox())!;
  const found = await page.evaluate(
    ({ box, source }) => {
      const rx = new RegExp(source);
      const pick = (
        window as unknown as {
          __zoatomyPickAll: (
            x: number,
            y: number,
          ) => { picked: string | null; hits: { id: string; point: V3 }[] };
        }
      ).__zoatomyPickAll;
      const steps = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6].map((k) => 0.5 + k * 0.05);
      const grid = steps.flatMap((fy) => steps.map((fx) => [fx, fy] as const));
      grid.sort((a, b) => Math.hypot(a[0] - 0.5, a[1] - 0.5) - Math.hypot(b[0] - 0.5, b[1] - 0.5));
      for (const [fx, fy] of grid) {
        const x = box.x + box.width * fx;
        const y = box.y + box.height * fy;
        // Only where the canvas itself is on top (not a panel over it).
        if (document.elementFromPoint(x, y)?.tagName !== "CANVAS") continue;
        const r = pick(x, y);
        const hit = r.hits.find((h) => h.id === r.picked);
        if (r.picked && hit && rx.test(r.picked)) return { x, y, id: r.picked, point: hit.point };
      }
      return null;
    },
    { box, source: match.source },
  );
  if (!found) throw new Error(`Nothing matching ${match} on screen`);
  return found;
}
const camKey = async (page: Page) => JSON.stringify(await camOf(page));

/** Wheel in on (x, y) until the camera stops coming closer (the nearest limit). */
async function zoomInFully(page: Page, x: number, y: number) {
  await page.mouse.move(x, y);
  let last = await camKey(page);
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -400);
    await settled(page);
    const now = await camKey(page);
    if (now === last) break;
    last = now;
  }
}
for (const target of [
  {
    name: "a finger bone",
    query: "?perf=1&sys=skeletal&cam=0.26,0.75,0.7,0.26,0.75,0.08",
    match: /^hs\.bone\.(distal|middle|proximal)-phalanx-of-.*-finger-of-hand\.l$/,
  },
  {
    name: "the eye",
    query: "?perf=1&sys=skeletal,nervous&cam=0.0,1.6,0.75,0.0,1.6,0.06",
    match: /^hs\.eye\./,
  },
]) {
  test(`zoom: the wheel gets close to ${target.name}, which stays under the pointer (owner review 12)`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto(`/${target.query}`);
    await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
    await settled(page);
    await expect(page).toHaveURL(/cam=/);
    const spot = await findOnScreen(page, target.match);
    await zoomInFully(page, spot.x, spot.y);
    const cam = await camOf(page);
    // Within a few centimetres of it (the nearest limit), and it's still what the pointer is on.
    expect(dist3(cam.position, spot.point)).toBeLessThan(0.06);
    const under = await pickAtPoint(page, spot.x, spot.y);
    expect(under?.id).toMatch(target.match);
    expect(dist3(under!.point, spot.point)).toBeLessThan(0.005);
  });
}

/**
 * The default body (with the left femur selected unless `light`), its first view published.
 * `light`: a smaller window and no selection, for the cross-section, whose capping and the
 * selection outline make each software-rendered frame take seconds at full size.
 */
async function openZoomScene(page: Page, light = false) {
  if (light) await page.setViewportSize({ width: 960, height: 600 });
  await page.goto(light ? "/?perf=1" : "/?perf=1&sel=hs.bone.femur.l");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await settled(page);
  await expect(page).toHaveURL(/cam=/);
  return await camOf(page);
}
async function wheelOn(page: Page, spot: { x: number; y: number }, delta = -600, times = 3) {
  const before = await camKey(page);
  await page.mouse.move(spot.x, spot.y);
  for (let i = 0; i < times; i++) await page.mouse.wheel(0, delta);
  await settled(page);
  expect(await camKey(page)).not.toBe(before);
}

test("zoom with the cross-section on aims at what is drawn; Reset view frames the body again (owner review 12)", async ({
  page,
}) => {
  const home = await openZoomScene(page, true);
  await page.locator("canvas").focus();
  await page.keyboard.press("c");
  await expect(page.getByTestId("cut-panel")).toBeVisible();
  await settled(page);
  const spot = await findOnScreen(page, /^hs\./);
  await wheelOn(page, spot);
  expect(dist3((await camOf(page)).position, spot.point)).toBeLessThan(
    dist3(home.position, spot.point),
  );
  const under = await pickAtPoint(page, spot.x, spot.y);
  expect(dist3(under!.point, spot.point)).toBeLessThan(0.01);
  await page.locator("canvas").focus();
  await page.keyboard.press("r");
  await settled(page);
  await expect
    .poll(async () => dist3((await camOf(page)).target, home.target))
    .toBeLessThan(dist3(home.position, home.target) * 0.05);
});

test("zoom in the exploded view; Focus then frames the selection (owner review 12)", async ({
  page,
}) => {
  const home = await openZoomScene(page);
  await page.locator("canvas").focus();
  await page.keyboard.press("e");
  await expect(page.getByTestId("explode-amount")).toBeVisible();
  await settled(page);
  const spot = await findOnScreen(page, /^hs\./);
  await wheelOn(page, spot);
  await page.locator("canvas").focus();
  await page.keyboard.press("f");
  await settled(page);
  // Framed on the femur: much nearer than the whole body, looking at it.
  await expect
    .poll(async () => {
      const c = await camOf(page);
      return dist3(c.position, c.target);
    })
    .toBeLessThan(dist3(home.position, home.target) * 0.6);
});

test("zoom over empty space while isolated keeps the camera by the body (owner review 12)", async ({
  page,
}) => {
  const home = await openZoomScene(page);
  await page.locator("canvas").focus();
  await page.keyboard.press("i");
  await settled(page);
  const box = (await page.locator("canvas").boundingBox())!;
  const corner = { x: box.x + 30, y: box.y + 30 };
  expect(await pickAtPoint(page, corner.x, corner.y)).toBeNull();
  await wheelOn(page, corner, -600, 6);
  expect(dist3((await camOf(page)).position, home.target)).toBeLessThan(
    dist3(home.position, home.target) * 1.2,
  );
});

test("a shared link opens the same zoomed view (owner review 12)", async ({ page, context }) => {
  await openZoomScene(page);
  const spot = await findOnScreen(page, /^hs\.bone\.femur\.l$/);
  await wheelOn(page, spot);
  const shared = await camOf(page);
  // The link carries that pose once the debounced URL write has run.
  await expect
    .poll(() => new URL(page.url()).searchParams.get("cam"))
    .toBe([...shared.position, ...shared.target].join(","));
  const other = await context.newPage();
  // The shared link itself, plus the test probe (perf=1 isn't part of a shared view).
  const link = new URL(page.url());
  link.searchParams.set("perf", "1");
  await other.goto(link.toString());
  await expect(other.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await expect(other.locator("main[data-settled='true']")).toBeVisible({ timeout: 30_000 });
  await expect(other).toHaveURL(/cam=/);
  const again = await camOf(other);
  expect(dist3(again.position, shared.position)).toBeLessThan(0.002);
  expect(dist3(again.target, shared.target)).toBeLessThan(0.002);
  const under = await pickAtPoint(other, spot.x, spot.y);
  expect(under?.id).toBe("hs.bone.femur.l");
});

test("the eyeballs show with the skin, though their own system is off; hiding them directly still works (owner review 13)", async ({
  page,
}) => {
  const requested: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/assets/nervous.")) requested.push(r.url());
  });
  await page.goto("/?perf=1&sys=integumentary&cam=0,1.6,0.55,0,1.6,0.05");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await settled(page);
  // An eye under the pointer, not the skin's inside; the nervous system itself stays off.
  const eye = await findOnScreen(page, /^hs\.eye\./);
  await expect(page.getByRole("checkbox", { name: "Nervous system" })).not.toBeChecked();
  // Only the file with the eyeballs was loaded, not the rest of the nervous system.
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.every((u) => u.includes("nervous.sense-organs"))).toBe(true);
  // Hiding the eyeball directly still hides it.
  await page.goto("/?perf=1&sys=integumentary&cam=0,1.6,0.55,0,1.6,0.05&sel=hs.group.eyeball");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await settled(page);
  await page.locator("canvas").focus();
  await page.keyboard.press("h");
  await settled(page);
  expect((await pickAtPoint(page, eye.x, eye.y))?.id ?? "").not.toMatch(/^hs\.eye\./);
  // Isolating something else hides them like everything else.
  await page.goto("/?perf=1&sys=integumentary&cam=0,1.6,0.55,0,1.6,0.05&sel=hs.skin&iso=1");
  await expect(page.locator("main[data-scene-ready='true']")).toBeVisible({ timeout: 60_000 });
  await settled(page);
  expect((await pickAtPoint(page, eye.x, eye.y))?.id ?? "").not.toMatch(/^hs\.eye\./);
});

test("a left or right part shows its pair group's description, labelled as the group's, with its source (owner review 13)", async ({
  page,
}) => {
  await page.goto("/?sys=skeletal,urinary&sel=hs.group.kidney.l");
  await expect(page.getByTestId("info-title")).toHaveText("Left kidney", { timeout: 60_000 });
  await expect(page.getByTestId("description-of-group")).toHaveText("About Kidney (both sides):");
  await expect(page.getByTestId("description-credit")).toContainText('Wikipedia: "Kidney"');
  await expect(page.getByText("No description yet")).toHaveCount(0);
  // Not for other child parts: a part inside the kidney keeps "No description yet".
  await page.goto("/?sys=skeletal,urinary&sel=hs.urinary.outer-cortex-of-kidney.l");
  await expect(page.getByTestId("info-title")).toHaveText("Outer cortex of kidney (left)", {
    timeout: 60_000,
  });
  await expect(page.getByTestId("description-of-group")).toHaveCount(0);
});

test("no left or right part sits apart from its pair: a sideless twin of a sided part was the source missing its side (owner review 13)", async ({
  request,
}) => {
  const index = (await (await request.get("/generated/species-index.json")).json()) as {
    species: { id: string; catalog: string }[];
  };
  const entry = index.species.find((x) => x.id === "homo-sapiens")!;
  const catalog = (await (await request.get(`/${entry.catalog}`)).json()) as {
    structures: {
      id: string;
      kind: string;
      laterality?: string;
      names: { preferred: { en: string } };
    }[];
    groupings: Record<string, { children: Record<string, string[]> }>;
  };
  const children = catalog.groupings["by-system"]!.children;
  const names = new Set(catalog.structures.map((s) => s.names.preferred.en));
  const lone = catalog.structures
    .filter((s) => s.kind === "structure" && !children[s.id]?.length)
    .filter((s) => s.laterality !== "left" && s.laterality !== "right")
    .filter(
      (s) =>
        names.has(`${s.names.preferred.en} (left)`) || names.has(`${s.names.preferred.en} (right)`),
    )
    .map((s) => s.names.preferred.en);
  expect(lone).toEqual([]);
  // Muscular system › Thorax: the iliocostalis colli is one entry with both sides.
  expect(children["hs.muscle.iliocostalis-colli-2"]).toEqual([
    "hs.muscle.iliocostalis-colli.l",
    "hs.muscle.iliocostalis-colli.r",
  ]);
  expect(children["hs.tree.muscular.thorax"]).not.toContain("hs.muscle.iliocostalis-colli.r");
});
