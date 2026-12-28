import type {
  MeshManifest,
  RegistryAsset,
  Relation,
  Source,
  SpeciesManifest,
  Structure,
} from "@zoatomy/anatomy-schema";

export interface DescriptionSource {
  structureId: string;
  paragraphs: string[];
  sources: string[];
  license?: string | undefined;
  file: string;
}

/** Everything read from content/species/<dir>/, already schema-validated. */
export interface SpeciesSource {
  dir: string;
  manifest: SpeciesManifest;
  structures: Structure[];
  relations: Relation[];
  sources: Source[];
  descriptions: DescriptionSource[];
}

export interface ValidationInput {
  species: SpeciesSource;
  meshManifest: MeshManifest | null;
  registry: RegistryAsset[];
  production: boolean;
}

export interface Issue {
  /** Stable rule code, used by tests and in messages. */
  rule: string;
  message: string;
  file?: string;
}
