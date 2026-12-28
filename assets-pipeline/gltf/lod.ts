import type { Document, Mesh, Node } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";

/**
 * Lighter versions of structure meshes for zoomed-out views (CLAUDE.md §6.10, ADR 0015).
 *
 * Each qualifying node gets a sibling node `<id>~lod1` with a simplified mesh (meshoptimizer) and
 * extras { lodOf, lodError } — lodError is the simplifier's geometric error in meters. The engine
 * swaps a structure to its LOD only while that error projects below ~1 device pixel, so it never
 * shows. The chunk must be quantized with one volume for the whole scene, so a structure and its
 * LOD share the same node transform and can swap inside one batch instance.
 */
export interface LodOptions {
  /** Target fraction of triangles. */
  ratio: number;
  /** Largest allowed geometric error in meters (simplification stops there). */
  maxError: number;
  /** Only meshes with more triangles than this get a LOD. */
  minTriangles: number;
}

export interface LodResult {
  indices: Uint32Array;
  /** Old vertex index for each new vertex (compacted). */
  remap: Uint32Array;
  /** Geometric error in meters. */
  error: number;
}

/** Simplifies one indexed triangle mesh and compacts its vertices. Pure apart from the WASM call. */
export function simplifyMesh(
  positions: Float32Array,
  indices: Uint32Array,
  opts: Pick<LodOptions, "ratio" | "maxError">,
): LodResult {
  const target = Math.max(3, Math.floor((indices.length / 3) * opts.ratio) * 3);
  const [simplified, error] = MeshoptSimplifier.simplify(
    indices,
    positions,
    3,
    target,
    opts.maxError,
    ["ErrorAbsolute", "LockBorder"],
  );
  const map = new Map<number, number>();
  const remap: number[] = [];
  const out = new Uint32Array(simplified.length);
  for (let i = 0; i < simplified.length; i++) {
    const v = simplified[i]!;
    let n = map.get(v);
    if (n === undefined) {
      n = remap.length;
      map.set(v, n);
      remap.push(v);
    }
    out[i] = n;
  }
  return { indices: out, remap: Uint32Array.from(remap), error };
}

/** A simplified copy of a mesh (same primitive order and materials). */
function simplifiedCopy(
  doc: Document,
  mesh: Mesh,
  name: string,
  opts: Pick<LodOptions, "ratio" | "maxError">,
): { mesh: Mesh; tris: number; outTris: number; error: number } {
  const buffer = doc.getRoot().listBuffers()[0]!;
  const out = doc.createMesh(name);
  let error = 0;
  let tris = 0;
  let outTris = 0;
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION")?.getArray();
    const idx = prim.getIndices()?.getArray();
    if (!(pos instanceof Float32Array) || !idx) continue;
    tris += idx.length / 3;
    const r = simplifyMesh(pos, Uint32Array.from(idx), opts);
    error = Math.max(error, r.error);
    outTris += r.indices.length / 3;
    const lp = doc.createPrimitive().setMaterial(prim.getMaterial());
    for (const semantic of prim.listSemantics()) {
      const src = prim.getAttribute(semantic)!;
      const size = src.getElementSize();
      const arr = src.getArray()!;
      const Ctor = arr.constructor as new (n: number) => typeof arr;
      const dst = new Ctor(r.remap.length * size);
      for (let i = 0; i < r.remap.length; i++)
        for (let c = 0; c < size; c++) dst[i * size + c] = arr[r.remap[i]! * size + c]!;
      lp.setAttribute(
        semantic,
        doc
          .createAccessor()
          .setType(src.getType())
          .setArray(dst)
          .setNormalized(src.getNormalized())
          .setBuffer(buffer),
      );
    }
    lp.setIndices(
      doc
        .createAccessor()
        .setType("SCALAR")
        .setArray(r.indices as Uint32Array<ArrayBuffer>)
        .setBuffer(buffer),
    );
    out.addPrimitive(lp);
  }
  return { mesh: out, tris, outTris, error };
}

/** Adds LOD sibling nodes for the given structure nodes. Returns how many were added. */
export async function addLods(
  doc: Document,
  nodes: readonly Node[],
  opts: LodOptions,
): Promise<number> {
  await MeshoptSimplifier.ready;
  const scene = doc.getRoot().listScenes()[0]!;
  let added = 0;
  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const tris = mesh
      .listPrimitives()
      .reduce((t, p) => t + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    if (tris <= opts.minTriangles) continue;
    const r = simplifiedCopy(doc, mesh, `${node.getName()}~lod1`, opts);
    const lodMesh = r.mesh;
    // Not worth it when simplification barely reduced the mesh.
    if (r.outTris > tris * 0.75 || lodMesh.listPrimitives().length === 0) {
      lodMesh.dispose();
      continue;
    }
    const extras = node.getExtras() as { structureId?: string; fiberAxis?: unknown };
    const lodNode = doc
      .createNode(`${node.getName()}~lod1`)
      .setMesh(lodMesh)
      .setExtras({
        lodOf: extras.structureId ?? node.getName(),
        lodError: Math.round(r.error * 1e6) / 1e6,
        ...(extras.fiberAxis ? { fiberAxis: extras.fiberAxis } : {}),
      });
    scene.addChild(lodNode);
    added++;
  }
  return added;
}

/**
 * Replaces each node's mesh with a simplified copy, for the lighter "lite" chunk variant served to
 * phones and tablets (ADR 0017). Structure nodes, names and extras stay the same. Returns triangle
 * totals before and after, and the largest geometric error in meters.
 */
export async function simplifyInPlace(
  doc: Document,
  nodes: readonly Node[],
  opts: Pick<LodOptions, "ratio" | "maxError">,
): Promise<{ before: number; after: number; maxError: number }> {
  await MeshoptSimplifier.ready;
  let before = 0;
  let after = 0;
  let maxError = 0;
  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const r = simplifiedCopy(doc, mesh, mesh.getName(), opts);
    before += r.tris;
    if (r.mesh.listPrimitives().length === 0) {
      r.mesh.dispose();
      after += r.tris;
      continue;
    }
    node.setMesh(r.mesh);
    mesh.dispose();
    after += r.outTris;
    maxError = Math.max(maxError, r.error);
  }
  return { before, after, maxError };
}

/**
 * Simplifies one mesh to at most `cap` triangles (borders locked), loosening the error bound until
 * the cap is met (up to 5 mm). For over-tessellated source parts on import.
 */
export async function simplifyToCap(
  positions: Float32Array,
  indices: Uint32Array,
  cap: number,
): Promise<LodResult> {
  await MeshoptSimplifier.ready;
  const ratio = cap / (indices.length / 3);
  let r = simplifyMesh(positions, indices, { ratio, maxError: 0.0005 });
  for (const maxError of [0.001, 0.002, 0.005]) {
    if (r.indices.length / 3 <= cap * 1.05) break;
    r = simplifyMesh(positions, indices, { ratio, maxError });
  }
  return r;
}
