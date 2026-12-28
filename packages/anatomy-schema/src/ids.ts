import { z } from "zod";

/**
 * All IDs: lowercase ASCII letters and digits, separated by single "." or "-" (CLAUDE.md §7.4).
 * This pattern accepts both FMA-style IDs ("fma52734") and namespaced IDs ("hs.bone.femur.l"),
 * so the ID scheme decision (D-08) stays open.
 */
export const ID_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

const idString = z
  .string()
  .regex(ID_PATTERN, "IDs use lowercase ASCII letters, digits, and single '.' or '-' separators");

export const StructureIdSchema = idString.brand<"StructureId">();
export type StructureId = z.infer<typeof StructureIdSchema>;

export const SpeciesIdSchema = idString.brand<"SpeciesId">();
export type SpeciesId = z.infer<typeof SpeciesIdSchema>;

export const SystemIdSchema = idString.brand<"SystemId">();
export type SystemId = z.infer<typeof SystemIdSchema>;

export const GroupingIdSchema = idString.brand<"GroupingId">();
export type GroupingId = z.infer<typeof GroupingIdSchema>;

export const RegionIdSchema = idString.brand<"RegionId">();
export type RegionId = z.infer<typeof RegionIdSchema>;

export const SourceIdSchema = idString.brand<"SourceId">();
export type SourceId = z.infer<typeof SourceIdSchema>;

export const MaterialPresetIdSchema = idString.brand<"MaterialPresetId">();
export type MaterialPresetId = z.infer<typeof MaterialPresetIdSchema>;

export const ChunkIdSchema = idString.brand<"ChunkId">();
export type ChunkId = z.infer<typeof ChunkIdSchema>;

export const ViewIdSchema = idString.brand<"ViewId">();
export type ViewId = z.infer<typeof ViewIdSchema>;

export const AssetIdSchema = idString.brand<"AssetId">();
export type AssetId = z.infer<typeof AssetIdSchema>;

export const RelationTypeSchema = z
  .string()
  .regex(/^[a-z][a-z_]*$/, "Relation types are snake_case")
  .brand<"RelationType">();
export type RelationType = z.infer<typeof RelationTypeSchema>;
