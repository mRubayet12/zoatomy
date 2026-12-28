import { z } from "zod";
import { AssetIdSchema, SourceIdSchema } from "./ids.ts";

/** A bibliography entry for names, hierarchy, relations or descriptions (sources.yaml). */
export const SourceSchema = z.object({
  id: SourceIdSchema,
  kind: z.enum(["terminology", "ontology", "publication", "website", "dataset", "generated"]),
  title: z.string().min(1),
  url: z.url().optional(),
  license: z.string().optional(),
  /** The reference the source asks to be cited with (shown on the Attributions page). */
  citation: z.string().optional(),
  note: z.string().optional(),
});
export type Source = z.infer<typeof SourceSchema>;

export const SourcesFileSchema = z.array(SourceSchema);

/** A third-party (or generated) asset in the license registry (CLAUDE.md §6.8). */
export const RegistryAssetSchema = z.object({
  id: AssetIdSchema,
  /** Title shown on the Attributions page. */
  title: z.string().min(1).optional(),
  /** Public link to the source (project page or download). */
  url: z.url().optional(),
  source: z.string().min(1),
  author: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.url().optional(),
  attribution: z.string().min(1),
  shareAlike: z.boolean(),
  nonCommercial: z.boolean(),
  modifications: z.string().default(""),
  /** License of Zoatomy's adapted meshes made from this asset (e.g. CC BY-SA 4.0 for BY-SA). */
  adaptedLicense: z.string().optional(),
  adaptedLicenseUrl: z.url().optional(),
  usedIn: z.array(z.string()).default([]),
  status: z.enum(["evaluation", "approved"]),
  devOnly: z.boolean().default(false),
  approvedBy: z.string().optional(),
  approvedOn: z.iso.date().optional(),
  checkedOn: z.iso.date(),
});
export type RegistryAsset = z.infer<typeof RegistryAssetSchema>;

export const RegistryFileSchema = z.array(RegistryAssetSchema);
