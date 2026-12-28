import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MeshManifest } from "@zoatomy/anatomy-schema";

/** Budgets from CLAUDE.md §6.10 and §8.2. */
export const BUDGETS = {
  maxChunkBytes: 8 * 1024 * 1024,
  /** CI fails when a chunk exceeds its budget by more than this fraction (§8.5). */
  tolerance: 0.1,
} as const;

export interface ChunkReport {
  chunkId: string;
  bytes: number;
  triangles: number;
  structures: number;
  overBudget: boolean;
}

export function evaluateBudget(manifest: MeshManifest): ChunkReport[] {
  return manifest.chunks.map((c) => ({
    chunkId: c.chunkId,
    bytes: c.bytes,
    triangles: c.structures.reduce((n, s) => n + s.triangleCount, 0),
    structures: c.structures.length,
    overBudget: c.bytes > BUDGETS.maxChunkBytes * (1 + BUDGETS.tolerance),
  }));
}

/** Writes a JSON report and a Markdown summary. Returns false if any chunk is over budget. */
export async function writeBudgetReport(manifest: MeshManifest, dir: string): Promise<boolean> {
  const rows = evaluateBudget(manifest);
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, `${manifest.speciesId}.budget.json`),
    JSON.stringify({ speciesId: manifest.speciesId, budgets: BUDGETS, chunks: rows }, null, 2) +
      "\n",
  );
  const kb = (n: number) => (n / 1024).toFixed(1);
  const lines = [
    `# Budget report: ${manifest.speciesId}`,
    "",
    "| Chunk | Size (KB) | Triangles | Structures | Within 8 MB budget |",
    "|---|---:|---:|---:|---|",
    ...rows.map(
      (r) =>
        `| ${r.chunkId} | ${kb(r.bytes)} | ${r.triangles} | ${r.structures} | ${r.overBudget ? "NO" : "yes"} |`,
    ),
    "",
  ];
  await writeFile(path.join(dir, `${manifest.speciesId}.summary.md`), lines.join("\n"));
  for (const r of rows) {
    console.log(
      `  ${r.chunkId}: ${kb(r.bytes)} KB, ${r.triangles} triangles${r.overBudget ? "  ← OVER BUDGET" : ""}`,
    );
  }
  return rows.every((r) => !r.overBudget);
}
