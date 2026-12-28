#!/usr/bin/env node
/**
 * The built human models, supplied as one GitHub Release download so the full atlas runs without
 * Blender or the source models.
 *
 *   pnpm models:fetch                 download the release archive, check its SHA-256, unpack it
 *   pnpm models:fetch --file <path>   the same from a local copy of the archive
 *   pnpm models:pack                  (maintainers) pack assets-pipeline/out/homo-sapiens into the
 *                                     archive and update assets-pipeline/models-release.json
 *
 * The archive unpacks to assets-pipeline/out/: the built chunks and their manifest under
 * homo-sapiens/, plus MODELS-LICENSE.md and the licence texts. `pnpm dev` and `pnpm build` then
 * compile the content against them. The models are CC BY-SA 4.0 (derived from Z-Anatomy) and
 * CC BY 4.0 (derived from the HuBMAP Human Reference Atlas): see LICENSE-ASSETS.md.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "assets-pipeline/models-release.json");
const outDir = path.join(root, "assets-pipeline/out");
const speciesDir = path.join(outDir, "homo-sapiens");
const marker = path.join(speciesDir, ".models-release");

const sha256 = (file) =>
  new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });

/** The archive's own README: what the files are, their licences and credits. */
const ARCHIVE_README = `# Zoatomy 3D models ({version})

Built 3D models of the human body for Zoatomy, an open-source 3D anatomy atlas:
https://github.com/mRubayet12/zoatomy (unpack into assets-pipeline/out/ with \`pnpm models:fetch\`).

## Licence

- Models adapted from Z-Anatomy (skeleton, joints, ligaments, joint capsules, muscles, heart and
  vessels, nerves and sense organs without the brain, skin, respiratory, digestive, male
  reproductive, endocrine and lymphatic systems): **CC BY-SA 4.0**, full text in
  LICENSES/CC-BY-SA-4.0.txt. Adaptations must keep this licence.
- Models adapted from the HuBMAP Human Reference Atlas (brain, urinary system, prostate, seminal
  glands, ejaculatory ducts, end part of the left ductus deferens): **CC BY 4.0**, full text in
  LICENSES/CC-BY-4.0.txt.

## Credits

- Z-Anatomy – The libre 3D atlas of anatomy (Gauthier Kervyn and Z-Anatomy contributors), commit
  4a317a3, CC BY-SA 4.0: https://github.com/Z-Anatomy/Models-of-human-anatomy. Derived from
  BodyParts3D © The Database Center for Life Science (Kousaku Okubo), CC BY 4.0.
- HuBMAP CCF 3D Reference Object Library, Human Reference Atlas v2.0 (Browne, Schlehlein, Herr II,
  Quardokus, Bueckle, Börner); Visible Human data, US NLM; brain from the Allen Human Reference
  Atlas. CC BY 4.0: https://github.com/hubmapconsortium/ccf-releases

Changes made by Zoatomy: exported and converted to glTF, renamed to Zoatomy structure IDs, split
into chunks, simplified and compressed (Meshopt), lighter copies added; HuBMAP organs placed into
the Z-Anatomy body and the brain mirrored left-right. Details per model: MODELS-LICENSE.md and
assets-pipeline/registry/assets.yaml in the repository.

Not medical advice; not reviewed by an anatomy expert.
`;

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function fetchModels(localFile) {
  const cfg = JSON.parse(readFileSync(configPath, "utf8"));
  if (!cfg.sha256) throw new Error(`${configPath} has no sha256: run \`pnpm models:pack\` first.`);
  if (existsSync(marker) && readFileSync(marker, "utf8").trim() === cfg.sha256) {
    console.log(`Models ${cfg.version} are already in place (assets-pipeline/out/homo-sapiens).`);
    return;
  }
  const work = mkdtempSync(path.join(tmpdir(), "zoatomy-models-"));
  try {
    let archive = localFile ? path.resolve(localFile) : path.join(work, cfg.file);
    if (!localFile) {
      console.log(`Downloading ${cfg.file} (${mb(cfg.bytes)}) from ${cfg.url}`);
      const res = await fetch(cfg.url, { redirect: "follow" });
      if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} ${res.statusText}`);
      writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
    } else if (!existsSync(archive)) throw new Error(`No such file: ${archive}`);
    const got = await sha256(archive);
    if (got !== cfg.sha256)
      throw new Error(
        `Checksum mismatch for ${path.basename(archive)}:\n  expected ${cfg.sha256}\n  got      ${got}`,
      );
    console.log(`Checksum OK (SHA-256 ${got.slice(0, 16)}…). Unpacking into assets-pipeline/out/`);
    rmSync(speciesDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    execFileSync("tar", ["-xzf", archive, "-C", outDir], { stdio: "inherit" });
    if (!existsSync(path.join(speciesDir, "mesh-manifest.json")))
      throw new Error("The archive did not contain homo-sapiens/mesh-manifest.json.");
    writeFileSync(marker, `${cfg.sha256}\n`);
    const n = readdirSync(speciesDir).filter((f) => f.endsWith(".glb")).length;
    console.log(`Done: ${n} model files. Next: \`pnpm dev\` (or \`pnpm build\`).`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function packModels() {
  const cfg = JSON.parse(readFileSync(configPath, "utf8"));
  if (!existsSync(path.join(speciesDir, "mesh-manifest.json")))
    throw new Error(
      "No built models in assets-pipeline/out/homo-sapiens (run the import and build).",
    );
  const stage = mkdtempSync(path.join(tmpdir(), "zoatomy-pack-"));
  try {
    const files = readdirSync(speciesDir)
      .filter((f) => !f.startsWith("."))
      .sort();
    mkdirSync(path.join(stage, "homo-sapiens"));
    for (const f of files)
      copyFileSync(path.join(speciesDir, f), path.join(stage, "homo-sapiens", f));
    copyFileSync(path.join(root, "LICENSE-ASSETS.md"), path.join(stage, "MODELS-LICENSE.md"));
    writeFileSync(
      path.join(stage, "README.md"),
      ARCHIVE_README.replaceAll("{version}", cfg.version),
    );
    mkdirSync(path.join(stage, "LICENSES"));
    for (const f of ["CC-BY-SA-4.0.txt", "CC-BY-4.0.txt"])
      copyFileSync(path.join(root, "LICENSES", f), path.join(stage, "LICENSES", f));
    const dist = path.join(root, "dist-models");
    mkdirSync(dist, { recursive: true });
    const archive = path.join(dist, cfg.file);
    const entries = [
      "README.md",
      "MODELS-LICENSE.md",
      "LICENSES",
      ...files.map((f) => `homo-sapiens/${f}`),
    ];
    execFileSync("tar", ["-czf", archive, "-C", stage, ...entries], {
      stdio: "inherit",
      env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
    cfg.sha256 = await sha256(archive);
    cfg.bytes = statSync(archive).size;
    writeFileSync(configPath, `${JSON.stringify(cfg, null, 2)}\n`);
    console.log(`Packed ${files.length} files into dist-models/${cfg.file} (${mb(cfg.bytes)})`);
    console.log(`SHA-256 ${cfg.sha256}`);
    console.log(
      `Upload it to the GitHub release "${cfg.version}" so it is served at:\n  ${cfg.url}`,
    );
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
const fileIdx = args.indexOf("--file");
const run =
  args[0] === "pack" ? packModels() : fetchModels(fileIdx >= 0 ? args[fileIdx + 1] : undefined);
run.catch((e) => {
  console.error(`\n${e.message}`);
  process.exit(1);
});
