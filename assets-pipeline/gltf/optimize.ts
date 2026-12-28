import { NodeIO, PropertyType, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

export async function createIO(): Promise<NodeIO> {
  await MeshoptEncoder.ready;
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
}

/**
 * Optimization steps (CLAUDE.md §8.3). Deliberately no `join`, `flatten` or `instance`:
 * each structure must stay its own named node (§6.2).
 * `prune` keeps leaf nodes because every node is a structure.
 */
export async function optimize(doc: Document, volume: "mesh" | "scene" = "mesh"): Promise<void> {
  await doc.transform(
    // Dedup data only; never merge meshes, so each structure keeps its own mesh.
    dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MATERIAL, PropertyType.TEXTURE] }),
    weld(),
    prune({ keepLeaves: true, keepExtras: true }),
    // "high" filters normals to 8-bit octahedral. Compared with 10-bit ("medium", +47 % bytes) in
    // close-ups of the glossy bone material: no visible difference (ADR 0007).
    meshopt({ encoder: MeshoptEncoder, level: "high", quantizationVolume: volume }),
  );
}

/** Fails if optimization lost, renamed or merged any structure node (§6.2). */
export function assertStructureNodes(
  doc: Document,
  expected: readonly string[],
  where: string,
): void {
  // LOD nodes (extras.lodOf) are not structures.
  const nodes = doc
    .getRoot()
    .listNodes()
    .filter((n) => n.getMesh() !== null && !(n.getExtras() as { lodOf?: unknown }).lodOf);
  const names = nodes.map((n) => n.getName());
  const meshes = new Set(nodes.map((n) => n.getMesh()));
  const missing = expected.filter((id) => !names.includes(id));
  const extra = names.filter((n) => !expected.includes(n));
  const badExtras = nodes.filter(
    (n) => (n.getExtras() as { structureId?: unknown }).structureId !== n.getName(),
  );
  if (missing.length || extra.length || badExtras.length || meshes.size !== nodes.length) {
    throw new Error(
      `${where}: structure nodes changed during optimization (missing: ${missing.join(", ") || "-"}; ` +
        `unexpected: ${extra.join(", ") || "-"}; bad extras: ${badExtras.map((n) => n.getName()).join(", ") || "-"}; ` +
        `shared meshes: ${nodes.length - meshes.size})`,
    );
  }
}
