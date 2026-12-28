/**
 * Builds the fixture species' GLB chunks from primitive shapes (CLAUDE.md §9 Phase 0).
 *
 * Steps per chunk: generate nodes named with structure IDs (§6.2) → optimize (dedup, weld,
 * Meshopt with quantization; never join/flatten so structure boundaries survive) → write GLB,
 * then a mesh manifest and a budget report for the species.
 *
 * Real anatomy chunks will come from Blender exports in Phase 1 and reuse optimize/report.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, getBounds } from "@gltf-transform/core";
import { z } from "zod";
import { parse } from "yaml";
import {
  Vec3Schema,
  type Bounds,
  type ChunkManifest,
  type MeshManifest,
} from "@zoatomy/anatomy-schema";
import { box, sphere, type RawGeometry } from "./primitives.ts";
import {
  explodeVector,
  sphereFromBounds,
  unionBounds,
  boundsCenter,
  round,
} from "./manifestMath.ts";
import { assertAssetsRegistered, loadRegistry } from "./registry.ts";
import { assertStructureNodes, createIO, optimize } from "./optimize.ts";
import { writeBudgetReport } from "./report.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const MeshSpec = z.discriminatedUnion("shape", [
  z.object({
    structureId: z.string(),
    shape: z.literal("box"),
    size: Vec3Schema,
    position: Vec3Schema,
  }),
  z.object({
    structureId: z.string(),
    shape: z.literal("sphere"),
    radius: z.number().positive(),
    position: Vec3Schema,
  }),
]);
const GeometrySpec = z.object({
  speciesId: z.string(),
  sourceAssets: z.array(z.string()).min(1),
  chunks: z.array(z.object({ id: z.string(), meshes: z.array(MeshSpec).min(1) })),
});

function addMesh(
  doc: Document,
  structureId: string,
  g: RawGeometry,
  position: [number, number, number],
) {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const pos = doc.createAccessor().setType("VEC3").setArray(g.positions).setBuffer(buffer);
  const nor = doc.createAccessor().setType("VEC3").setArray(g.normals).setBuffer(buffer);
  const idx = doc.createAccessor().setType("SCALAR").setArray(g.indices).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", pos)
    .setAttribute("NORMAL", nor)
    .setIndices(idx);
  const mesh = doc.createMesh(structureId).addPrimitive(prim);
  // Node name = structure ID, and the ID is repeated in extras (§6.2).
  return doc
    .createNode(structureId)
    .setMesh(mesh)
    .setTranslation(position)
    .setExtras({ structureId, schema: 1 });
}

function toBounds(b: { min: number[]; max: number[] }): Bounds {
  return {
    min: [round(b.min[0]!), round(b.min[1]!), round(b.min[2]!)],
    max: [round(b.max[0]!), round(b.max[1]!), round(b.max[2]!)],
  };
}

async function main() {
  const specPath = path.join(ROOT, "assets-source/_dev/fixture-species/geometry.yaml");
  const spec = GeometrySpec.parse(parse(await readFile(specPath, "utf8")));
  const registry = await loadRegistry(path.join(ROOT, "assets-pipeline/registry/assets.yaml"));
  assertAssetsRegistered(spec.sourceAssets, registry, specPath);

  const outDir = path.join(ROOT, "assets-pipeline/out", spec.speciesId);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const io = await createIO();

  // First pass: build documents and measure bounds before compression changes transforms.
  const built = spec.chunks.map((chunk) => {
    const doc = new Document();
    doc.createBuffer();
    const scene = doc.createScene(chunk.id);
    const entries = chunk.meshes.map((m) => {
      const g = m.shape === "box" ? box(...m.size) : sphere(m.radius);
      const node = addMesh(doc, m.structureId, g, m.position);
      scene.addChild(node);
      return {
        structureId: m.structureId,
        bounds: toBounds(getBounds(node)),
        triangleCount: g.indices.length / 3,
      };
    });
    return { chunk, doc, entries };
  });

  const speciesCenter = boundsCenter(
    unionBounds(built.flatMap((b) => b.entries.map((e) => e.bounds))),
  );
  const chunks: ChunkManifest[] = [];

  for (const { chunk, doc, entries } of built) {
    await optimize(doc);
    assertStructureNodes(
      doc,
      entries.map((e) => e.structureId),
      chunk.id,
    );
    const file = `${chunk.id}.glb`;
    const bytes = await io.writeBinary(doc);
    await writeFile(path.join(outDir, file), bytes);
    chunks.push({
      chunkId: chunk.id as ChunkManifest["chunkId"],
      file,
      bytes: bytes.byteLength,
      sourceAssets: spec.sourceAssets as ChunkManifest["sourceAssets"],
      structures: entries.map((e) => {
        const s = sphereFromBounds(e.bounds);
        return {
          structureId: e.structureId as ChunkManifest["structures"][number]["structureId"],
          node: e.structureId,
          triangleCount: e.triangleCount,
          bounds: e.bounds,
          sphere: {
            center: s.center.map((v) => round(v)) as typeof s.center,
            radius: round(s.radius),
          },
          explodeVector: explodeVector(speciesCenter, s.center),
        };
      }),
    });
  }

  const manifest: MeshManifest = {
    schema: 1,
    speciesId: spec.speciesId as MeshManifest["speciesId"],
    chunks,
  };
  await writeFile(
    path.join(outDir, "mesh-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const ok = await writeBudgetReport(manifest, path.join(ROOT, "assets-pipeline/reports"));
  console.log(
    `Built ${chunks.length} chunk(s) for ${spec.speciesId} → ${path.relative(ROOT, outDir)}`,
  );
  if (!ok) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
