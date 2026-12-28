#!/usr/bin/env node
/**
 * Deletes regenerable pipeline intermediates and Blender backup files (CLAUDE.md §1.6).
 * Never touches assets-source/*.blend, content/, or assets-downloads/ archives.
 * Usage: pnpm assets:clean
 */
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  ".cache",
  "assets-pipeline/out",
  "apps/web/public/generated",
  "apps/web/dist",
  "test-results",
  "playwright-report",
];

for (const t of targets) {
  const p = path.join(ROOT, t);
  if (existsSync(p)) {
    rmSync(p, { recursive: true, force: true });
    console.log(`removed ${t}`);
  }
}

// Blender's numbered backups (.blend1, .blend2, …) are never needed.
function removeBackups(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) removeBackups(p);
    else if (/\.blend\d+$/.test(e.name)) {
      rmSync(p);
      console.log(`removed ${path.relative(ROOT, p)}`);
    }
  }
}
removeBackups(path.join(ROOT, "assets-source"));
console.log("Done. Rebuild with: pnpm build");
