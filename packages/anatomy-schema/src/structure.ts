import { z } from "zod";
import { LocalizedTextSchema, Vec3Schema } from "./common.ts";
import {
  GroupingIdSchema,
  MaterialPresetIdSchema,
  RegionIdSchema,
  RelationTypeSchema,
  SourceIdSchema,
  StructureIdSchema,
  SystemIdSchema,
} from "./ids.ts";

export const LateralitySchema = z.enum(["left", "right", "midline", "bilateral"]);
export type Laterality = z.infer<typeof LateralitySchema>;

export const MeshStatusSchema = z.enum(["present", "planned", "none"]);
export type MeshStatus = z.infer<typeof MeshStatusSchema>;

export const ReviewStatusSchema = z.enum(["draft", "reviewed", "approved"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ParentLinkSchema = z.object({
  grouping: GroupingIdSchema,
  parent: StructureIdSchema,
  order: z.number().int().optional(),
});
export type ParentLink = z.infer<typeof ParentLinkSchema>;

/** A structure record (CLAUDE.md §7.3). */
export const StructureSchema = z
  .object({
    id: StructureIdSchema,
    /**
     * "structure" has its own mesh (or will), "group" collects other nodes, "region" is a named part
     * of one or more meshes with no mesh of its own (e.g. a flexure of the colon; see `region`).
     */
    kind: z.enum(["structure", "group", "region"]),
    names: z.object({
      preferred: LocalizedTextSchema,
      /**
       * Compact label for the navigation tree where the preferred name repeats its parent's context
       * (e.g. "Upper limb" under "Muscular system"). The full name shows on hover and in the info panel.
       */
      short: LocalizedTextSchema.optional(),
      latin: z.string().min(1).optional(),
      synonyms: z.array(LocalizedTextSchema).optional(),
    }),
    externalIds: z
      .object({
        fma: z.string().optional(),
        ta2: z.string().optional(),
        uberon: z.string().optional(),
      })
      .optional(),
    systems: z.array(SystemIdSchema).min(1),
    regions: z.array(RegionIdSchema).optional(),
    laterality: LateralitySchema.optional(),
    pairedWith: StructureIdSchema.optional(),
    depthLayer: z.string().optional(),
    material: MaterialPresetIdSchema.optional(),
    meshStatus: MeshStatusSchema,
    parents: z.array(ParentLinkSchema).default([]),
    explodeOverride: Vec3Schema.optional(),
    contentRef: z.string().optional(),
    /**
     * For kind "region": the meshes it is part of, and where on them (a sphere in model space).
     * Selecting it highlights those meshes and frames the sphere.
     */
    region: z
      .object({
        of: z.array(StructureIdSchema).min(1),
        center: Vec3Schema,
        radius: z.number().positive(),
      })
      .optional(),
    /** Short factual caveats about how the model shows this structure, each with its sources. */
    notes: z
      .array(z.object({ text: LocalizedTextSchema, sources: z.array(SourceIdSchema).min(1) }))
      .optional(),
    sources: z.array(SourceIdSchema).min(1, "Every structure needs at least one source"),
    reviewStatus: ReviewStatusSchema,
  })
  .superRefine((s, ctx) => {
    if (s.meshStatus === "present" && s.material === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "A structure with meshStatus 'present' needs a material preset",
        path: ["material"],
      });
    }
    if ((s.kind === "region") !== (s.region !== undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "A region needs `region` (the meshes it is part of), and only regions have one",
        path: ["region"],
      });
    }
    if (s.kind !== "structure" && s.meshStatus === "present") {
      ctx.addIssue({
        code: "custom",
        message: "Groups and regions have no mesh of their own; use meshStatus 'none'",
        path: ["meshStatus"],
      });
    }
  });
export type Structure = z.infer<typeof StructureSchema>;

/** A typed, directional relation (CLAUDE.md §7.5). */
export const RelationSchema = z.object({
  from: StructureIdSchema,
  type: RelationTypeSchema,
  to: StructureIdSchema,
  sources: z.array(SourceIdSchema).min(1),
  note: LocalizedTextSchema.optional(),
});
export type Relation = z.infer<typeof RelationSchema>;
