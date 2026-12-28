import { z } from "zod";
import { LocalizedTextSchema } from "./common.ts";
import { ChunkIdSchema, SpeciesIdSchema, StructureIdSchema, SystemIdSchema } from "./ids.ts";
import { SourceSchema } from "./sources.ts";
import { SpeciesManifestSchema } from "./species.ts";
import { RelationSchema, StructureSchema } from "./structure.ts";

/** An asset chunk after the content build: has a hashed URL and its size. */
export const CompiledChunkSchema = z.object({
  id: ChunkIdSchema,
  systems: z.array(SystemIdSchema).min(1),
  url: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  /** Lighter variant for phones and tablets (ADR 0017); same structures, simplified meshes. */
  lite: z.object({ url: z.string().min(1), bytes: z.number().int().nonnegative() }).optional(),
  /** Systems that show some of this chunk's structures too (`alsoShows`): load it for them. */
  alsoFor: z.array(SystemIdSchema).optional(),
});
export type CompiledChunk = z.infer<typeof CompiledChunkSchema>;

/** The catalog bundle the app consumes (CLAUDE.md §7.6). */
export const CompiledCatalogSchema = z.object({
  schema: z.literal(1),
  speciesId: SpeciesIdSchema,
  manifest: SpeciesManifestSchema.omit({ assetChunks: true }),
  chunks: z.array(CompiledChunkSchema),
  structures: z.array(StructureSchema),
  /** Relations with symmetric types expanded in both directions. */
  relations: z.array(RelationSchema),
  /** Per grouping: ordered root IDs and ordered child lists. */
  groupings: z.record(
    z.string(),
    z.object({
      roots: z.array(StructureIdSchema),
      children: z.record(z.string(), z.array(StructureIdSchema)),
    }),
  ),
  sources: z.array(SourceSchema),
  /**
   * Each structure's body region from the asset pipeline (exploded view, ADR 0040): region ID
   * (".l"/".r" for paired regions), share of the structure inside it, and the bones it moves with.
   */
  bodyRegions: z
    .record(
      StructureIdSchema,
      z.object({
        r: z.string(),
        s: z.number(),
        f: z.array(StructureIdSchema).optional(),
      }),
    )
    .optional(),
});
export type CompiledCatalog = z.infer<typeof CompiledCatalogSchema>;

export const DescriptionSchema = z.object({
  structureId: StructureIdSchema,
  /** Plain paragraphs of text (Markdown rendering arrives with the content work in Phase 4). */
  paragraphs: z.array(z.string()),
  sources: z.array(z.string()),
  license: z.string().optional(),
});
export const DescriptionsBundleSchema = z.object({
  schema: z.literal(1),
  descriptions: z.record(z.string(), DescriptionSchema),
});
export type DescriptionsBundle = z.infer<typeof DescriptionsBundleSchema>;

export const AttributionsSchema = z.object({
  schema: z.literal(1),
  assets: z.array(
    z.object({
      id: z.string(),
      title: z.string().optional(),
      author: z.string(),
      url: z.string().optional(),
      attribution: z.string(),
      license: z.string(),
      licenseUrl: z.string().optional(),
      shareAlike: z.boolean(),
      adaptedLicense: z.string().optional(),
      adaptedLicenseUrl: z.string().optional(),
      source: z.string(),
      modifications: z.string(),
      structures: z.array(StructureIdSchema),
    }),
  ),
});
export type Attributions = z.infer<typeof AttributionsSchema>;

/** Top-level list of compiled species, served at a fixed URL. */
export const SpeciesIndexSchema = z.object({
  schema: z.literal(1),
  species: z.array(
    z.object({
      id: SpeciesIdSchema,
      displayName: LocalizedTextSchema,
      fixture: z.boolean(),
      catalog: z.string(),
      searchIndex: z.string(),
      meshManifest: z.string(),
      descriptions: z.string(),
      attributions: z.string(),
    }),
  ),
});
export type SpeciesIndex = z.infer<typeof SpeciesIndexSchema>;
