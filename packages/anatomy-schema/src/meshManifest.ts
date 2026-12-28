import { z } from "zod";
import { BoundsSchema, SphereSchema, Vec3Schema } from "./common.ts";
import { AssetIdSchema, ChunkIdSchema, SpeciesIdSchema, StructureIdSchema } from "./ids.ts";

/** One mesh node in a built chunk (CLAUDE.md §6.2). */
export const MeshEntrySchema = z.object({
  structureId: StructureIdSchema,
  node: z.string().min(1),
  triangleCount: z.number().int().nonnegative(),
  bounds: BoundsSchema,
  sphere: SphereSchema,
  explodeVector: Vec3Schema,
});
export type MeshEntry = z.infer<typeof MeshEntrySchema>;

export const ChunkManifestSchema = z.object({
  chunkId: ChunkIdSchema,
  /** File name inside the pipeline output folder (unhashed). */
  file: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  /** Lighter variant of the same structures for phones and tablets (ADR 0017). */
  lite: z
    .object({
      file: z.string().min(1),
      bytes: z.number().int().nonnegative(),
      triangles: z.number().int().nonnegative(),
    })
    .optional(),
  sourceAssets: z.array(AssetIdSchema).min(1),
  structures: z.array(MeshEntrySchema),
});
export type ChunkManifest = z.infer<typeof ChunkManifestSchema>;

/** Pipeline output for one species. */
export const MeshManifestSchema = z.object({
  schema: z.literal(1),
  speciesId: SpeciesIdSchema,
  chunks: z.array(ChunkManifestSchema),
});
export type MeshManifest = z.infer<typeof MeshManifestSchema>;
