import { z } from "zod";

/** Localized text. English is required; other languages are optional (CLAUDE.md §3.8). */
export const LocalizedTextSchema = z
  .object({ en: z.string().min(1) })
  .catchall(z.string().min(1))
  .refine((v) => Object.keys(v).every((k) => /^[a-z]{2}(-[A-Z]{2})?$/.test(k)), {
    message: "Language keys must be BCP-47 style, e.g. 'en' or 'pt-BR'",
  });
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colors are #RRGGBB");

export const BoundsSchema = z.object({ min: Vec3Schema, max: Vec3Schema });
export type Bounds = z.infer<typeof BoundsSchema>;

export const SphereSchema = z.object({ center: Vec3Schema, radius: z.number().nonnegative() });
export type Sphere = z.infer<typeof SphereSchema>;
