import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { RegistryFileSchema, type RegistryAsset } from "@zoatomy/anatomy-schema";

export async function loadRegistry(file: string): Promise<RegistryAsset[]> {
  return RegistryFileSchema.parse(parse(await readFile(file, "utf8")));
}

/** The pipeline refuses to export geometry whose source isn't in the registry (§6.8). */
export function assertAssetsRegistered(
  assetIds: readonly string[],
  registry: readonly RegistryAsset[],
  where: string,
  opts: { commercialSafe?: boolean } = {},
): void {
  const known = new Map(registry.map((a) => [a.id as string, a]));
  for (const id of assetIds) {
    const asset = known.get(id);
    if (!asset) {
      throw new Error(
        `${where}: source asset "${id}" is not in assets-pipeline/registry/assets.yaml`,
      );
    }
    if (opts.commercialSafe && asset.nonCommercial) {
      throw new Error(
        `${where}: source asset "${id}" is non-commercial and --commercial-safe is set`,
      );
    }
  }
}
