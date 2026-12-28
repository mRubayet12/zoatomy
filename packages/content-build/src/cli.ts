import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "./build.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const production = process.argv.includes("--production");
const speciesArg = process.argv.indexOf("--species");
const only =
  speciesArg > -1 ? (process.argv[speciesArg + 1] ?? "").split(",").filter(Boolean) : undefined;

const result = await buildAll({
  speciesRoot: path.join(ROOT, "content/species"),
  pipelineOut: path.join(ROOT, "assets-pipeline/out"),
  registryFile: path.join(ROOT, "assets-pipeline/registry/assets.yaml"),
  outDir: path.join(ROOT, "apps/web/public/generated"),
  urlPrefix: "generated",
  production,
  ...(only ? { only } : {}),
});

if (result.issues.length) {
  console.error(`Content build failed with ${result.issues.length} problem(s):`);
  for (const i of result.issues) {
    console.error(`  [${i.rule}] ${i.file ? path.relative(ROOT, i.file) + ": " : ""}${i.message}`);
  }
  process.exit(1);
}
if (result.species.length === 0) {
  console.error(
    production
      ? "Production build contains no species (the fixture species is excluded from production)."
      : "No species found in content/species.",
  );
  process.exit(1);
}
console.log(`Compiled ${result.species.join(", ")}${production ? " (production)" : ""}`);
