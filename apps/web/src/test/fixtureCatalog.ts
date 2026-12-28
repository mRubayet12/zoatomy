import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CompiledCatalogSchema, type CompiledCatalog } from "@zoatomy/anatomy-schema";

/**
 * Loads the compiled fixture species catalog produced by `pnpm content:build`.
 * Tests use it to prove the UI works from data, not from hard-coded anatomy (CLAUDE.md §10.4).
 */
export function loadFixtureCatalog(): CompiledCatalog {
  const dir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../public/generated/species/fixture-species",
  );
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    throw new Error(
      "Compiled fixture species not found. Run `pnpm assets:build && pnpm content:build` first.",
    );
  }
  const file = files.find((f) => f.startsWith("catalog.") && f.endsWith(".json"));
  if (!file) throw new Error(`No catalog in ${dir}`);
  return CompiledCatalogSchema.parse(JSON.parse(readFileSync(path.join(dir, file), "utf8")));
}
