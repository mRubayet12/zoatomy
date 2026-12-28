/**
 * Builds GLB chunks for imported species from the raw exports in .cache/raw/<species>/
 * (written by `pnpm assets:import`). Skips quietly when no raw export exists (e.g. in CI).
 *
 * Per chunk: copy the raw document, keep only the chunk's nodes, rename them to structure IDs with
 * extras { structureId, schema, sourceName } (§6.2), measure bounds, optimize, verify, write.
 */
import { openEdges } from "./watertight.ts";
import { markInnerWall, type InnerWall } from "./innerWall.ts";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getBounds, type Document } from "@gltf-transform/core";
import { cloneDocument, prune, weld } from "@gltf-transform/functions";
import type { ChunkManifest, MeshManifest } from "@zoatomy/anatomy-schema";
import {
  boundsCenter,
  explodeVector,
  round,
  sphereFromBounds,
  unionBounds,
} from "./manifestMath.ts";
import { principalAxis } from "./fiberAxis.ts";
import { addLods, simplifyInPlace, type LodOptions } from "./lod.ts";
import { smoothNormalsWithin, weldNormalsAcross } from "./weldNormals.ts";
import { assertStructureNodes, createIO, optimize } from "./optimize.ts";
import { assertAssetsRegistered, loadRegistry } from "./registry.ts";
import { writeBudgetReport } from "./report.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

type ChunkPlan = {
  registryId: string;
  /** Source material → preset for mesh parts with their own look (e.g. Tendon → tendon). */
  partPresets?: Record<string, string>;
  /** Store each node's fiber axis (principal axis) in its extras (ADR 0011). */
  fibers?: boolean;
  /** Smooth normals across meshes that share borders (skin patches, ADR 0012). */
  weldNormals?: boolean;
  /** Smoother shading for source meshes whose name matches, surface unchanged (owner review 9). */
  smoothNormals?: { pattern: string; passes: number }[];
  /** Lighter meshes for zoomed-out views (ADR 0015). */
  lod?: LodOptions;
  /** A simplified copy of each chunk for phones and tablets (ADR 0017). */
  lite?: Pick<LodOptions, "ratio" | "maxError">;
  /** Mark the skin's inner-wall vertices (`_INNER` = 1), so only its outer wall is lifted (ADR 0036). */
  innerWall?: InnerWall;
  chunks: Record<string, { sourceName: string; id: string }[]>;
};

async function buildChunk(
  raw: Document,
  nodes: { sourceName: string; id: string }[],
  chunkId: string,
  partPresets: Record<string, string>,
  fibers: boolean,
  lod: LodOptions | undefined,
  lite: Pick<LodOptions, "ratio" | "maxError"> | undefined,
  innerWall?: InnerWall,
) {
  const doc = cloneDocument(raw);
  let openCount = 0;
  const wanted = new Map(nodes.map((n) => [n.sourceName, n.id]));
  for (const node of doc.getRoot().listNodes()) {
    // Match on extras.sourceName: Blender may suffix exported node names (".001").
    const sourceName = (node.getExtras() as { sourceName?: unknown }).sourceName;
    const id = typeof sourceName === "string" ? wanted.get(sourceName) : undefined;
    if (!id) {
      node.dispose();
      continue;
    }
    let fiberAxis: [number, number, number] | null = null;
    if (fibers) {
      // World-space positions: the exporter applied each object's transform (node is identity).
      const positions = (node.getMesh()?.listPrimitives() ?? []).flatMap((p) =>
        Array.from(p.getAttribute("POSITION")?.getArray() ?? []),
      );
      fiberAxis = principalAxis(positions);
    }
    // Closed meshes get stencil caps in a cross-section; open ones the flat fallback (ADR 0035).
    const closed = openEdges(node) === 0;
    if (!closed) openCount++;
    node.setName(id).setExtras({
      structureId: id,
      schema: 1,
      sourceName,
      closed,
      ...(fiberAxis ? { fiberAxis } : {}),
    });
  }
  if (innerWall) markInnerWall(doc, innerWall);
  await doc.transform(prune({ keepLeaves: false, keepExtras: true }));
  if (openCount)
    console.log(`  ${openCount} of ${nodes.length} meshes are not closed (cross-section fallback)`);
  // Mesh parts with their own preset carry it in material extras (→ material.userData.preset).
  for (const m of doc.getRoot().listMaterials()) {
    const preset = partPresets[m.getName()];
    if (preset) m.setExtras({ ...m.getExtras(), preset });
  }
  const found = doc
    .getRoot()
    .listNodes()
    .map((n) => n.getName());
  const missing = nodes.filter((n) => !found.includes(n.id));
  if (missing.length)
    throw new Error(
      `${chunkId}: missing nodes in raw export: ${missing.map((m) => m.sourceName).join(", ")}`,
    );

  const entries = doc
    .getRoot()
    .listNodes()
    .filter((n) => n.getMesh())
    .map((n) => {
      const b = getBounds(n);
      const tris = n
        .getMesh()!
        .listPrimitives()
        .reduce(
          (t, p) => t + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION")!.getCount()) / 3,
          0,
        );
      return {
        id: n.getName(),
        bounds: {
          min: b.min.map((v) => round(v)),
          max: b.max.map((v) => round(v)),
        } as ChunkManifest["structures"][number]["bounds"],
        tris,
      };
    });
  let lods = 0;
  let liteDoc: Document | null = null;
  let liteStats: Awaited<ReturnType<typeof simplifyInPlace>> | null = null;
  const meshNodes = (d: Document) =>
    d
      .getRoot()
      .listNodes()
      .filter((n) => n.getMesh());
  // Weld first so the simplifier sees connected surfaces (optimize() welds again; idempotent).
  if (lod || lite) await doc.transform(weld());
  if (lite) {
    // From the full-detail meshes, before LOD nodes are added: the lite variant has no LODs.
    liteDoc = cloneDocument(doc);
    liteStats = await simplifyInPlace(liteDoc, meshNodes(liteDoc), lite);
  }
  if (lod) lods = await addLods(doc, meshNodes(doc), lod);
  return { doc, entries, lods, liteDoc, liteStats };
}

async function buildSpecies(species: string) {
  const rawDir = path.join(ROOT, ".cache/raw", species);
  const plans = readdirSync(rawDir).filter((f) => f.endsWith(".chunks.json"));
  const registry = await loadRegistry(path.join(ROOT, "assets-pipeline/registry/assets.yaml"));
  const io = await createIO();
  const outDir = path.join(ROOT, "assets-pipeline/out", species);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const built: {
    chunkId: string;
    doc: Document;
    entries: Awaited<ReturnType<typeof buildChunk>>["entries"];
    assets: string[];
    lods: number;
    liteDoc: Document | null;
  }[] = [];
  for (const planFile of plans) {
    const system = planFile.replace(/\.chunks\.json$/, "");
    const plan = JSON.parse(readFileSync(path.join(rawDir, planFile), "utf8")) as ChunkPlan;
    assertAssetsRegistered([plan.registryId], registry, planFile);
    const raw = await io.read(path.join(rawDir, `${system}.glb`));
    if (plan.weldNormals) {
      const prims = raw
        .getRoot()
        .listMeshes()
        .flatMap((m) => m.listPrimitives())
        .flatMap((p) => {
          const pos = p.getAttribute("POSITION")?.getArray();
          const nor = p.getAttribute("NORMAL")?.getArray();
          return pos && nor instanceof Float32Array ? [{ positions: pos, normals: nor }] : [];
        });
      const n = weldNormalsAcross(prims);
      console.log(`  ${system}: smoothed ${n} border normals across meshes`);
    }
    for (const rule of plan.smoothNormals ?? []) {
      const re = new RegExp(rule.pattern);
      let count = 0;
      for (const node of raw.getRoot().listNodes()) {
        const name = (node.getExtras() as { sourceName?: unknown }).sourceName;
        if (typeof name !== "string" || !re.test(name)) continue;
        for (const p of node.getMesh()?.listPrimitives() ?? []) {
          const pos = p.getAttribute("POSITION")?.getArray();
          const nor = p.getAttribute("NORMAL")?.getArray();
          if (!pos || !(nor instanceof Float32Array)) continue;
          smoothNormalsWithin(pos, nor, p.getIndices()?.getArray() ?? null, rule.passes);
          count++;
        }
      }
      console.log(`  ${system}: smoother shading for ${count} parts matching ${rule.pattern}`);
    }
    for (const [chunkId, nodes] of Object.entries(plan.chunks)) {
      if (!nodes.length) continue;
      const { doc, entries, lods, liteDoc, liteStats } = await buildChunk(
        raw,
        nodes,
        chunkId,
        plan.partPresets ?? {},
        plan.fibers ?? false,
        plan.lod,
        plan.lite,
        plan.innerWall,
      );
      if (lods) console.log(`  ${chunkId}: ${lods} LOD meshes`);
      if (liteStats)
        console.log(
          `  ${chunkId}: lite variant ${liteStats.before} → ${liteStats.after} triangles ` +
            `(max error ${(liteStats.maxError * 1000).toFixed(2)} mm)`,
        );
      built.push({ chunkId, doc, entries, assets: [plan.registryId], lods, liteDoc });
    }
  }

  const center = boundsCenter(unionBounds(built.flatMap((b) => b.entries.map((e) => e.bounds))));
  const chunks: ChunkManifest[] = [];
  for (const b of built) {
    // One quantization volume per chunk when it has LODs, so a structure and its LOD share a transform.
    await optimize(b.doc, b.lods > 0 ? "scene" : "mesh");
    assertStructureNodes(
      b.doc,
      b.entries.map((e) => e.id),
      b.chunkId,
    );
    const file = `${b.chunkId}.glb`;
    const bytes = await io.writeBinary(b.doc);
    writeFileSync(path.join(outDir, file), bytes);
    let lite: ChunkManifest["lite"];
    if (b.liteDoc) {
      await optimize(b.liteDoc, "mesh");
      assertStructureNodes(
        b.liteDoc,
        b.entries.map((e) => e.id),
        `${b.chunkId} (lite)`,
      );
      const liteFile = `${b.chunkId}.lite.glb`;
      const liteBytes = await io.writeBinary(b.liteDoc);
      writeFileSync(path.join(outDir, liteFile), liteBytes);
      const triangles = b.liteDoc
        .getRoot()
        .listMeshes()
        .flatMap((m) => m.listPrimitives())
        .reduce((t, p) => t + (p.getIndices()?.getCount() ?? 0) / 3, 0);
      lite = { file: liteFile, bytes: liteBytes.byteLength, triangles };
    }
    chunks.push({
      chunkId: b.chunkId as ChunkManifest["chunkId"],
      file,
      bytes: bytes.byteLength,
      ...(lite ? { lite } : {}),
      sourceAssets: b.assets as ChunkManifest["sourceAssets"],
      structures: b.entries.map((e) => {
        const s = sphereFromBounds(e.bounds);
        return {
          structureId: e.id as ChunkManifest["structures"][number]["structureId"],
          node: e.id,
          triangleCount: e.tris,
          bounds: e.bounds,
          sphere: {
            center: s.center.map((v) => round(v)) as typeof s.center,
            radius: round(s.radius),
          },
          explodeVector: explodeVector(center, s.center),
        };
      }),
    });
  }
  const manifest: MeshManifest = {
    schema: 1,
    speciesId: species as MeshManifest["speciesId"],
    chunks,
  };
  writeFileSync(path.join(outDir, "mesh-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const ok = await writeBudgetReport(manifest, path.join(ROOT, "assets-pipeline/reports"));
  console.log(`Built ${chunks.length} chunk(s) for ${species} → ${path.relative(ROOT, outDir)}`);
  return ok;
}

async function main() {
  const rawRoot = path.join(ROOT, ".cache/raw");
  const species = existsSync(rawRoot) ? readdirSync(rawRoot) : [];
  if (!species.length) {
    console.log(
      "No imported raw exports in .cache/raw (run `pnpm assets:import`); skipping imported species.",
    );
    return;
  }
  let ok = true;
  for (const s of species) ok = (await buildSpecies(s)) && ok;
  if (!ok) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
