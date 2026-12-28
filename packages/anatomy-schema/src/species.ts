import { z } from "zod";
import { HexColorSchema, LocalizedTextSchema, Vec3Schema } from "./common.ts";
import {
  ChunkIdSchema,
  GroupingIdSchema,
  MaterialPresetIdSchema,
  RelationTypeSchema,
  SpeciesIdSchema,
  StructureIdSchema,
  SystemIdSchema,
  ViewIdSchema,
} from "./ids.ts";

/** Each species declares its own anatomical frame in glTF space (CLAUDE.md §6.3). */
export const AnatomicalFrameSchema = z.object({
  /** Superior (humans) or dorsal (quadrupeds). */
  up: Vec3Schema,
  /** Anterior (humans) or cranial (quadrupeds). */
  forward: Vec3Schema,
  /** The subject's left. */
  left: Vec3Schema,
  units: z.literal("meters"),
  /**
   * Height (y) of the ground the model stands on, when it has one (humans: 0, the soles; ADR 0002).
   * The floor shadow sits there, so a system shown on its own (e.g. the lungs) casts none.
   * Without it, the shadow sits under the lowest loaded structure.
   */
  floor: z.number().optional(),
});
export type AnatomicalFrame = z.infer<typeof AnatomicalFrameSchema>;

export const SystemSchema = z.object({
  id: SystemIdSchema,
  name: LocalizedTextSchema,
  colorSwatch: HexColorSchema,
  /** The group structure that is the root of this system in the by-system grouping. */
  rootNode: StructureIdSchema,
  /** Shown in the default scene (default true). Hidden systems load when first shown (FR-SYS-07). */
  defaultVisible: z.boolean().optional(),
  /** Nodes of this system hidden at start (e.g. fasciae that would cover the muscles). */
  defaultHiddenNodes: z.array(StructureIdSchema).optional(),
  /**
   * Systems drawn as a faint, non-clickable ghost while this system is viewed alone, so small
   * scattered structures have a body around them (e.g. the skeleton behind the lymph nodes; owner
   * review 2026-12-24). Applies when every shown system asks for context and none of the context
   * systems is shown; the viewer can turn it off.
   */
  context: z.array(SystemIdSchema).optional(),
  /**
   * Nodes of other systems shown whenever this system is shown (display only; they keep their own
   * systems, and hiding them directly still hides them). E.g. the eyeballs, so the skin's eye
   * openings aren't empty (owner review 13).
   */
  alsoShows: z.array(StructureIdSchema).optional(),
  /** Nodes of this system with a starting opacity (e.g. the cornea, so the iris shows). */
  defaultNodeOpacity: z
    .array(z.object({ node: StructureIdSchema, opacity: z.number().min(0).max(1) }))
    .optional(),
});
export type System = z.infer<typeof SystemSchema>;

export const GroupingSchema = z.object({
  id: GroupingIdSchema,
  name: LocalizedTextSchema,
  default: z.boolean().optional(),
});
export type Grouping = z.infer<typeof GroupingSchema>;

export const ViewSchema = z.object({
  id: ViewIdSchema,
  label: LocalizedTextSchema,
  /** Direction from the target toward the camera, in the species' glTF space. */
  direction: Vec3Schema,
  /** Screen-up direction for this view. */
  up: Vec3Schema,
  shortcut: z.string().length(1).optional(),
  /** Short face label for the view cube, e.g. "A" or "Dor". */
  short: z.string().min(1).max(3).optional(),
});
export type View = z.infer<typeof ViewSchema>;

export const MaterialPresetSchema = z.object({
  id: MaterialPresetIdSchema,
  name: LocalizedTextSchema,
  color: HexColorSchema,
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1),
  /**
   * Preset used instead while the structure is selected or isolated: its natural colour, when the
   * normal view uses a display colour (e.g. the zonular fibres and vitreous body drawn dark so the
   * eye reads cleanly from the front; owner review 2026-12-24).
   */
  naturalPreset: MaterialPresetIdSchema.optional(),
  /**
   * Smallest on-screen size, in CSS pixels across, for structures with this preset: smaller ones
   * are drawn (and picked) larger around their own centre when zoomed out, easing back to their
   * real size as the camera comes closer. Display only; positions and sizes in data don't change.
   */
  minScreenPx: z.number().positive().optional(),
  /**
   * Outer surface (e.g. skin): while drawn opaque and uncut, its depth is pulled this far toward the
   * camera (meters), so structures that poke through it by less than that stay hidden behind it.
   * Display only: nothing moves, and transparent, ghost or cut variants don't do it (ADR 0036).
   */
  surfaceLift: z.number().positive().max(0.05).optional(),
  /**
   * Colour of the inner wall of a sheet (vertices the pipeline marks as inner, e.g. the skin's
   * inside), seen through openings such as the ear slits or the nostrils (owner review 10).
   * Display only; drawn mostly flat, so it reads as a muted surface instead of a dark shadow.
   */
  innerColor: HexColorSchema.optional(),
  /**
   * Cross-section fill order (owner review 7): fills of higher priority are drawn later, so where
   * structures overlap on the cut (a vessel inside a muscle's mesh, the medulla inside the kidney)
   * the inner or thinner one stays on top. Default 0.
   */
  capPriority: z.number().int().min(-10).max(10).optional(),
  /**
   * A structure of this preset whose cut face is smaller than this on screen (CSS px) gets no fill
   * or outline in a cross-section: thin tubes cut across read as specks (owner review 9).
   */
  capMinPx: z.number().min(0).max(40).optional(),
  /**
   * A thin sheet (skin, fasciae, serous membranes): its cut is a rim a few millimetres wide, drawn
   * by its own back faces in the fill colour instead of the stencil fill, which would cover most of
   * the screen for it (owner review 7, frame time).
   */
  capSheet: z.boolean().optional(),
  /** Color used for cross-section caps (§6.7). Defaults to `color`. */
  capColor: HexColorSchema.optional(),
  /** Soft, warm grazing-angle sheen (a cheap stand-in for subsurface scattering). 0–1. */
  sheen: z.number().min(0).max(1).optional(),
  sheenColor: HexColorSchema.optional(),
  sheenRoughness: z.number().min(0).max(1).optional(),
  /**
   * Strength of the ordinary (dielectric) highlight, 0–1 (default 1). 0 removes the grazing-angle
   * sheen that lights rolled edges, e.g. the iris's outer rim (owner review 7). Rich tier only.
   */
  specular: z.number().min(0).max(1).optional(),
  /** Thin glossy layer (e.g. tooth enamel). 0–1. */
  clearcoat: z.number().min(0).max(1).optional(),
  clearcoatRoughness: z.number().min(0).max(1).optional(),
  /**
   * Procedural muscle fiber striations along each mesh's fiber axis (ADR 0011). Period in meters
   * (one groove), strength 0–1 of the bump and darkening. Rich tier only.
   */
  fibers: z
    .object({
      period: z.number().positive(),
      strength: z.number().min(0).max(1),
    })
    .optional(),
});
export type MaterialPreset = z.infer<typeof MaterialPresetSchema>;

export const AssetChunkSchema = z.object({
  id: ChunkIdSchema,
  systems: z.array(SystemIdSchema).min(1),
});
export type AssetChunk = z.infer<typeof AssetChunkSchema>;

export const VariantSchema = z.object({
  id: z.string().min(1),
  default: z.boolean().optional(),
  /** What body the model shows (e.g. sex and age), shown under "About this model" in Help. */
  description: LocalizedTextSchema.optional(),
});

export const PresetSchema = z.object({
  id: z.string().min(1),
  label: LocalizedTextSchema,
  systems: z.array(
    z.object({
      system: SystemIdSchema,
      visible: z.boolean(),
      opacity: z.number().min(0).max(1).default(1),
    }),
  ),
  /**
   * Nodes shown or hidden on top of the systems (e.g. the eyeballs with the skin, while the
   * nervous system they belong to stays hidden). A node's setting wins over its systems (FR-SYS-05).
   */
  nodes: z
    .array(
      z.object({
        node: StructureIdSchema,
        visible: z.boolean(),
        opacity: z.number().min(0).max(1).optional(),
      }),
    )
    .optional(),
});
export type Preset = z.infer<typeof PresetSchema>;

export const SpeciesManifestSchema = z.object({
  id: SpeciesIdSchema,
  schemaVersion: z.literal(1),
  displayName: LocalizedTextSchema,
  scientificName: z.string().min(1),
  /** Test-only species. Excluded from production builds. */
  fixture: z.boolean().default(false),
  variants: z.array(VariantSchema).min(1),
  anatomicalFrame: AnatomicalFrameSchema,
  terminology: z.string().min(1),
  systems: z.array(SystemSchema).min(1),
  groupings: z.array(GroupingSchema).min(1),
  views: z.array(ViewSchema).min(1),
  defaultView: ViewIdSchema,
  depthLayers: z.array(z.string().min(1)).default([]),
  relationTypes: z
    .array(
      z.object({
        id: RelationTypeSchema,
        label: LocalizedTextSchema,
        /** Label for the reverse direction, e.g. "Has parts" for part_of. */
        inverseLabel: LocalizedTextSchema.optional(),
        symmetric: z.boolean(),
      }),
    )
    .default([]),
  materialPresets: z.array(MaterialPresetSchema).min(1),
  presets: z.array(PresetSchema).default([]),
  /**
   * Groups labelled as one while zoomed out, then as their parts when closer (labels, ADR 0034):
   * either a catalog group (`node`), or a label-only group with a terminology name and a pattern
   * over member structure IDs. Paired members are labelled per side.
   */
  labelGroups: z
    .array(
      z.object({
        node: StructureIdSchema.optional(),
        name: LocalizedTextSchema.optional(),
        latin: z.string().optional(),
        /** Regular expression over structure IDs (label-only groups). */
        members: z.string().optional(),
        /** Where the name comes from (label-only groups), e.g. "TA2". */
        source: z.string().optional(),
        /**
         * One label for both sides (e.g. "Teeth"), instead of one per side for a group whose parts
         * are all left or right (owner review 7).
         */
        bothSides: z.boolean().optional(),
      }),
    )
    .default([]),
  assetChunks: z.array(AssetChunkSchema).default([]),
  /**
   * Our own navigation tree (owner review 10): system → body region → structure. The regions in
   * order (a region with `parts` gets one group per part, e.g. the upper limb: shoulder, arm,
   * forearm, hand; IDs from `bodyRegions.regions`), the source groups kept as one structure made
   * of several meshes (`wholes`, e.g. the heart), and the name of the group for structures that
   * lie in several regions. Without it the source's tree is kept (e.g. the fixture species).
   */
  tree: z
    .object({
      regions: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z][a-z-]*$/),
            name: LocalizedTextSchema.optional(),
            parts: z.array(z.string()).optional(),
          }),
        )
        .min(1),
      wholes: z.array(StructureIdSchema).default([]),
      several: z.object({ name: LocalizedTextSchema }),
    })
    .optional(),
  /**
   * Structures left out of cross-sections (neither clipped nor drawn while a cut is on), each with
   * the reason: e.g. a source mesh that runs through another structure's space (owner review 8).
   */
  /**
   * Body regions for the exploded view (owner review 8, ADR 0040): the regions, and how the asset
   * pipeline assigns each structure to one (source groups first, else its vertices' nearest
   * reference bones, refined in the trunk by the diaphragm and the pelvic brim).
   */
  bodyRegions: z
    .object({
      regions: z
        .array(
          z.object({
            id: z.string().regex(/^[a-z][a-z-]*$/),
            name: LocalizedTextSchema,
            /** One per side (IDs get ".l" / ".r"). */
            paired: z.boolean().default(false),
            /** The region it hangs from (limbs): its parts never move back toward it. */
            parent: z.string().optional(),
          }),
        )
        .min(1),
      /** Source groups that name a region: every structure under them belongs to it. */
      fromGroups: z.array(
        z.object({ region: z.string(), nodes: z.array(StructureIdSchema).min(1) }),
      ),
      /** Reference bones per region (structure ID patterns) for the nearest-bone rule. */
      bones: z.array(z.object({ region: z.string(), pattern: z.string() })).min(1),
      /** Trunk refinement: above or below the diaphragm, below the pelvic brim. */
      trunk: z
        .object({
          thorax: z.string(),
          abdomen: z.string(),
          pelvis: z.string(),
          diaphragm: StructureIdSchema,
          /** The pelvic brim plane runs through the sacrum's top front point and the symphysis's top. */
          sacrum: StructureIdSchema,
          symphysis: StructureIdSchema,
        })
        .optional(),
      /** Structures that move with the bones they touch (joint parts, teeth): ID patterns. */
      follow: z.array(
        z.object({
          pattern: z.string(),
          /** At most this many bones (nearest first). */ max: z
            .number()
            .int()
            .positive()
            .optional(),
          /** Only bones whose ID matches (e.g. the menisci rest on the tibia; owner review 9). */
          bones: z.string().optional(),
        }),
      ),
      /** A structure with less than this share of itself in its main region spans regions. */
      spanShare: z.number().min(0).max(1),
      /**
       * Extra movement at 100 % for structures whose default looks wrong (CLAUDE.md §6.5), in
       * metres in the species' frame, e.g. the mandible down from the skull (owner review 8).
       */
      overrides: z.array(z.object({ id: StructureIdSchema, offset: Vec3Schema })).default([]),
    })
    .optional(),
  cutLeaveOut: z.array(z.object({ id: StructureIdSchema, reason: z.string().min(1) })).default([]),
  /**
   * Display only (owner review 9): while every `cover` structure is drawn fully opaque and nothing
   * is cut, exploded or in X-ray, structures of these body regions are not drawn, except `keep`
   * (leaves or groups, e.g. the eyeballs seen through the eye openings) and the selection. So holes
   * in the skin show only the skin's inside.
   */
  skinCover: z
    .object({
      cover: z.array(StructureIdSchema).min(1),
      regions: z.array(z.string()).min(1),
      keep: z.array(StructureIdSchema).default([]),
      reason: z.string().min(1),
    })
    .optional(),
  /**
   * Display only (owner review 9): hidden in the normal view; drawn when any `shownWhen` structure
   * is not drawn fully opaque, a cut is on, or it is selected, hovered or isolated.
   */
  displayHidden: z
    .array(
      z.object({
        id: StructureIdSchema,
        shownWhen: z.array(StructureIdSchema).min(1),
        reason: z.string().min(1),
      }),
    )
    .default([]),
});
export type SpeciesManifest = z.infer<typeof SpeciesManifestSchema>;
