#!/usr/bin/env node
/**
 * Prints the disk use of every area counted against the 20 GB project limit (CLAUDE.md §1.6).
 * Usage: pnpm disk:report
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = homedir();
const WORKING_BUDGET = 16 * 1024 ** 3;
const HARD_LIMIT = 20 * 1024 ** 3;

/** Size in bytes via `du -sk` (follows no symlinks; hard links in one call are counted once). */
function du(...paths) {
  const existing = paths.filter((p) => existsSync(p));
  if (!existing.length) return 0;
  try {
    const out = execFileSync("du", ["-sk", "-c", ...existing], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const total = out.trim().split("\n").pop() ?? "0";
    return Number.parseInt(total, 10) * 1024;
  } catch {
    return 0;
  }
}

function findNodeModules(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.name === "node_modules") out.push(p);
    else findNodeModules(p, out);
  }
  return out;
}

const fmt = (b) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`;

const nodeModules = findNodeModules(ROOT);
const pwCache = path.join(HOME, "Library/Caches/ms-playwright");
const pwBuilds = existsSync(pwCache)
  ? readdirSync(pwCache).filter((d) =>
      /^(chromium|chromium_headless_shell|firefox|webkit|ffmpeg)-\d+$/.test(d),
    )
  : [];

const rows = [
  ["Repository total (everything below)", du(ROOT), true],
  ["  .git (history + LFS objects)", du(path.join(ROOT, ".git"))],
  ["  node_modules (links into the pnpm store)", du(...nodeModules)],
  ["  assets-source/ (Blender sources)", du(path.join(ROOT, "assets-source"))],
  ["  assets-downloads/ (source model downloads)", du(path.join(ROOT, "assets-downloads"))],
  ["  assets-pipeline/out/ (pipeline output)", du(path.join(ROOT, "assets-pipeline/out"))],
  ["  .cache/", du(path.join(ROOT, ".cache"))],
  [
    "  apps/web/dist + public/generated",
    du(path.join(ROOT, "apps/web/dist"), path.join(ROOT, "apps/web/public/generated")),
  ],
  [
    "  test output (test-results, playwright-report)",
    du(path.join(ROOT, "test-results"), path.join(ROOT, "playwright-report")),
  ],
  ["pnpm store (shared with other pnpm projects)", du(path.join(HOME, "Library/pnpm/store")), true],
  [
    `Playwright browsers (${pwBuilds.join(", ") || "none"})`,
    du(...pwBuilds.map((d) => path.join(pwCache, d))),
    true,
  ],
  ["pnpm itself (Homebrew)", du("/opt/homebrew/Cellar/pnpm"), true],
  [
    "Blender app + user data",
    du("/Applications/Blender.app", path.join(HOME, "Library/Application Support/Blender")),
    true,
  ],
];

const total = rows.filter((r) => r[2]).reduce((n, r) => n + r[1], 0);
const width = Math.max(...rows.map((r) => r[0].length)) + 2;
console.log("Zoatomy disk report (CLAUDE.md §1.6)\n");
for (const [label, bytes] of rows) console.log(`${label.padEnd(width)}${fmt(bytes).padStart(10)}`);
console.log("-".repeat(width + 10));
console.log(`${"Total counted against the limit".padEnd(width)}${fmt(total).padStart(10)}`);
console.log(
  `\nWorking budget 16 GB: ${((total / WORKING_BUDGET) * 100).toFixed(1)} % used. Hard limit 20 GB.`,
);
console.log(
  "Note: node_modules are hard links into the pnpm store, so the store figure overlaps with them.",
);
if (total > WORKING_BUDGET) {
  console.error("\nOVER THE 16 GB WORKING BUDGET: stop adding data and tell the owner.");
  process.exitCode = total > HARD_LIMIT ? 2 : 1;
}
