/**
 * pnpm assets:import [--system skeletal]
 *
 * 1. Verifies the pinned Z-Anatomy archive (refuses any other version: D-10).
 * 2. Unpacks Startup.blend into .cache/sources/z-anatomy (git-ignored).
 * 3. Runs Blender headless (auto-exec disabled) to export the system as a raw GLB + JSON.
 * 4. Assigns stable IDs, builds catalog YAML, relations and a chunk plan (import/zanatomy.ts).
 *
 * Writes: content/species/homo-sapiens/{structures,relations}/<system>.yaml (generated),
 * assets-pipeline/mappings/z-anatomy-ids.yaml (ID map, committed, append-only),
 * .cache/raw/homo-sapiens/<system>.{glb,source.json,chunks.json}, and an import summary.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { contactSphere } from "./regions.ts";
import { pelvicBrimPlane } from "./landmarks.ts";
import { importSystem, parseTa2, type IdMap, type SourceObject } from "./zanatomy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SPECIES = "homo-sapiens";
const rel = (p: string) => path.join(ROOT, p);
/** Meshes with fewer triangles get one Catmull-Clark level at export (ADR 0007). Env override for measuring. */

const Config = z.object({
  registryId: z.string(),
  commit: z.string(),
  archive: z.object({ path: z.string(), sha256: z.string(), member: z.string() }),
  termList: z.object({ path: z.string(), sha256: z.string() }),
  unpackTo: z.string(),
  exclude: z.array(z.object({ pattern: z.string(), reason: z.string() })),
  systems: z.record(
    z.string(),
    z.object({
      collection: z.string(),
      rootGroup: z.string(),
      extraRoots: z.array(z.string()).optional(),
      zoatomySystem: z.string(),
      chunks: z.record(z.string(), z.array(z.string())),
      categoryRules: z
        .array(
          z.object({
            material: z.string().optional(),
            materialPattern: z.string().optional(),
            category: z.string(),
            preset: z.string(),
          }),
        )
        .optional(),
      partPresets: z.record(z.string(), z.string()).optional(),
      /** Compute each mesh's fiber axis for the muscle fiber shader (ADR 0011). */
      fibers: z.boolean().optional(),
      /** Smooth normals across meshes sharing borders, e.g. skin patches (ADR 0012). */
      weldNormals: z.boolean().optional(),
      /** Smoother shading for crumpled source meshes, surface unchanged (owner review 9). */
      smoothNormals: z
        .array(z.object({ pattern: z.string(), passes: z.number().int().min(1).max(20) }))
        .optional(),
      /** Lighter meshes for zoomed-out views (ADR 0015). */
      lod: z
        .object({ ratio: z.number(), maxError: z.number(), minTriangles: z.number().int() })
        .optional(),
      /** A simplified copy of each chunk for phones and tablets (ADR 0017). */
      lite: z.object({ ratio: z.number(), maxError: z.number() }).optional(),
      /** Mark the skin's inner-wall vertices so only its outer wall is lifted (ADR 0036). */
      innerWall: z.object({ body: z.string(), meshes: z.array(z.string()) }).optional(),
      rootName: z.string().optional(),
      /** The root group hangs under this existing structure ID instead of being the system root. */
      rootParent: z.string().optional(),
      /** Group-ID namespace for several imports from one collection (zanatomy.ts). */
      groupIdNamespace: z.string().optional(),
      excludeGroups: z.array(z.object({ group: z.string(), reason: z.string() })).optional(),
      keepGroups: z.array(z.string()).optional(),
      onlyUnderRoot: z.boolean().optional(),
      /** Objects from outside the root group, hung under an existing structure (any source). */
      adopt: z.array(z.object({ name: z.string(), parent: z.string() })).optional(),
      /** Curves split in two at a fraction of their length (e.g. jejunum and ileum, ADR 0024). */
      splitCurves: z
        .array(
          z.object({
            name: z.string(),
            fraction: z.number().gt(0).lt(1),
            first: z.string(),
            rest: z.string(),
          }),
        )
        .optional(),
      /** Meshes cut by the horizontal plane through a curve's start point (e.g. the caecum). */
      splitMeshes: z
        .array(
          z.object({
            name: z.string(),
            below: z.string(),
            above: z.string(),
            /** The horizontal plane through this curve's start point… */
            atCurveStart: z.string().optional(),
            /** …or a plane measured from our skeleton (`below`: the side under it), or an
             * explicit plane in glTF axes (`below`: against the normal, `above`: along it). */
            plane: z
              .union([
                z.enum(["pelvic-brim"]),
                z.object({
                  point: z.tuple([z.number(), z.number(), z.number()]),
                  normal: z.tuple([z.number(), z.number(), z.number()]),
                  /** Cut only near the point; the rest follows by connectivity. */
                  radius: z.number().positive().optional(),
                }),
              ])
              .optional(),
          }),
        )
        .optional(),
      /** Source objects exported under another name (a label corrected after review). */
      rename: z.record(z.string(), z.string()).optional(),
      /** English names corrected after the TA2 lookup; the old name becomes a synonym. */
      displayNames: z
        .array(
          z.object({
            pattern: z.string(),
            replace: z.string(),
            source: z.string(),
            latin: z.string().optional(),
            latinQualifier: z.string().optional(),
            replaceLatin: z.boolean().optional(),
          }),
        )
        .optional(),
      /** Presets by object name (regex), after the material rules. */
      presetByName: z.array(z.object({ pattern: z.string(), preset: z.string() })).optional(),
      /** Left objects rebuilt as mirror images of their right counterparts (source defects). */
      mirrorFrom: z.record(z.string(), z.string()).optional(),
      /** FMA IDs for structures (by export name), from a cited source. */
      externalIds: z.array(z.object({ name: z.string(), fma: z.string() })).optional(),
      /** Named regions where two meshes meet (e.g. colic flexures), measured from the export. */
      regions: z
        .array(
          z.object({
            name: z.string(),
            /** [host, other]; `other` may list several objects separated by "|". */
            between: z.tuple([z.string(), z.string()]),
            synonyms: z.array(z.string()).optional(),
            /** The other objects come from this system's raw export instead (e.g. "reproductive"). */
            otherExport: z.string().optional(),
            /** Contact distance in meters (default 5 mm). */
            contact: z.number().positive().optional(),
            /** The region lies on the host only: measured from its vertices, hosted by it alone. */
            hostOnly: z.boolean().optional(),
          }),
        )
        .optional(),
      notes: z
        .array(
          z.object({ name: z.string(), text: z.string(), sources: z.array(z.string()).min(1) }),
        )
        .optional(),
      /** Further systems for matching objects (a structure shared between systems). */
      alsoSystems: z
        .array(z.object({ pattern: z.string(), systems: z.array(z.string()).min(1) }))
        .optional(),
      /** Extra synonyms for objects (by export name), with the source that uses them. */
      synonyms: z
        .array(z.object({ name: z.string(), add: z.array(z.string()).min(1), source: z.string() }))
        .optional(),
      /** Objects of this system left out by name (regex), e.g. replaced by another source. */
      exclude: z.array(z.object({ pattern: z.string(), reason: z.string() })).optional(),
      /** Tube resolution by median radius for bevelled curves, largest first (ADR 0013). */
      curves: z
        .array(
          z.object({
            minRadius: z.number().nonnegative(),
            bevelResolution: z.number().int().nonnegative(),
            resolutionU: z.number().int().positive(),
          }),
        )
        .optional(),
      /** Fuse patches into closed surfaces (ADR 0012); objects go to the first matching group. */
      merge: z
        .object({
          skipMaterials: z.array(z.string()),
          groups: z.array(
            z
              .object({
                name: z.string(),
                /** "fuse" (default): voxel remesh. "join": weld open tiles, no remesh (review 11). */
                mode: z.enum(["fuse", "join"]).optional(),
                voxel: z.number().positive().optional(),
                targetTris: z.number().int().positive().optional(),
                /** join: seam weld distance, sheet thickness (m), Catmull-Clark levels. */
                weld: z.number().positive().optional(),
                thickness: z.number().positive().optional(),
                levels: z.number().int().min(0).max(3).optional(),
                chainIncludes: z.string().optional(),
                nameSuffix: z.string().optional(),
                /** Objects whose name matches stay out of this group (they fall to the next). */
                excludePattern: z.string().optional(),
                /** fuse: tiles without the source's solidify get this thickness (m), inward. */
                thicken: z.number().positive().optional(),
              })
              .refine((g) => g.mode === "join" || (g.voxel && g.targetTris), {
                message: "a fuse group needs voxel and targetTris",
              }),
          ),
        })
        .optional(),
      depthLayer: z.string().optional(),
      shortLabels: z.array(z.object({ pattern: z.string(), replace: z.string() })).optional(),
      depthLayers: z.array(z.object({ group: z.string(), layer: z.string() })).optional(),
      /** One Catmull-Clark level below this many triangles, two below `twiceBelow` (ADR 0007). */
      subdivide: z
        .object({
          below: z.number().int(),
          twiceBelow: z.number().int(),
          /** Extra level where the median dihedral angle is above this (degrees; ADR 0016). */
          angularAbove: z.number().optional(),
          /** …only for meshes below this many triangles after the size rules. */
          angularMaxTris: z.number().int().optional(),
          /** Name patterns smoothed whatever their angle (faceted silhouettes, ADR 0018). */
          alsoSmooth: z.array(z.string()).optional(),
        })
        .optional(),
    }),
  ),
});

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function verify(file: string, expected: string, what: string): void {
  if (!existsSync(file))
    throw new Error(
      `${what} not found at ${path.relative(ROOT, file)}. Download the pinned version first.`,
    );
  const got = sha256(file);
  if (got !== expected) {
    throw new Error(
      `${what} checksum mismatch (got ${got.slice(0, 12)}…, pinned ${expected.slice(0, 12)}…). ` +
        "Only the pinned Z-Anatomy version may be used (D-10: never update past 2026-12-16).",
    );
  }
}

function header(title: string): string {
  return [
    `# GENERATED by \`pnpm assets:import\` from Z-Anatomy (pinned commit) — ${title}.`,
    "# Do not edit by hand: change assets-pipeline/sources/z-anatomy.yaml or the importer and re-run.",
    "# Names and hierarchy: Z-Anatomy (CC BY-SA 4.0). Latin names and TA2 codes: Z-Anatomy's TA2.csv",
    "# (exact English matches only; TA2 terms are on the pre-launch checklist). reviewStatus: draft.",
    "",
  ].join("\n");
}

/** Vertices (world, our frame) of the named objects in a raw export. */
async function rawVertices(glb: string, names: string[]) {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(glb);
  const out: number[] = [];
  for (const n of doc.getRoot().listNodes()) {
    const sn = (n.getExtras() as { sourceName?: string }).sourceName;
    if (!sn || !names.includes(sn) || !n.getMesh()) continue;
    const wm = n.getWorldMatrix();
    for (const p of n.getMesh()!.listPrimitives()) {
      const a = p.getAttribute("POSITION")!;
      const v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, v);
        for (let c = 0; c < 3; c++)
          out.push(wm[c]! * v[0]! + wm[4 + c]! * v[1]! + wm[8 + c]! * v[2]! + wm[12 + c]!);
      }
    }
  }
  return out;
}

/**
 * Turns named planes (e.g. "pelvic-brim", measured from our skeleton's raw export) into explicit
 * planes in Blender's axes (glTF x, y, z → Blender x, −z, y) for the export script.
 */
async function resolveSplitPlanes(
  splits: {
    name: string;
    below: string;
    above: string;
    atCurveStart?: string | undefined;
    plane?:
      | "pelvic-brim"
      | {
          point: [number, number, number];
          normal: [number, number, number];
          radius?: number | undefined;
        }
      | undefined;
  }[],
  rawDir: string,
) {
  const toBlender = (v: readonly number[]) => [v[0]!, -v[2]!, v[1]!];
  return Promise.all(
    splits.map(async (m) => {
      if (!m.plane) {
        if (!m.atCurveStart) throw new Error(`splitMeshes ${m.name}: give atCurveStart or plane`);
        return { name: m.name, below: m.below, above: m.above, atCurveStart: m.atCurveStart };
      }
      if (typeof m.plane === "object") {
        return {
          name: m.name,
          below: m.below,
          above: m.above,
          plane: {
            co: toBlender(m.plane.point),
            no: toBlender(m.plane.normal),
            ...(m.plane.radius ? { radius: m.plane.radius } : {}),
          },
        };
      }
      const skel = path.join(rawDir, "skeletal.glb");
      if (!existsSync(skel)) throw new Error("Run `pnpm assets:import --system skeletal` first.");
      const brim = pelvicBrimPlane(
        await rawVertices(skel, ["Sacrum"]),
        await rawVertices(skel, ["Hip bone.l", "Hip bone.r"]),
      );
      console.log(
        `  pelvic brim: promontory (${brim.promontory.map((v) => v.toFixed(3)).join(", ")}), pubic top (${brim.pubicTop.map((v) => v.toFixed(3)).join(", ")})`,
      );
      return {
        name: m.name,
        below: m.below,
        above: m.above,
        plane: { co: toBlender(brim.point), no: toBlender(brim.normal) },
      };
    }),
  );
}

async function main() {
  const systemArg = process.argv.includes("--system")
    ? process.argv[process.argv.indexOf("--system") + 1]
    : undefined;
  const cfg = Config.parse(
    parse(readFileSync(rel("assets-pipeline/sources/z-anatomy.yaml"), "utf8")),
  );
  verify(rel(cfg.archive.path), cfg.archive.sha256, "Z-Anatomy archive");
  verify(rel(cfg.termList.path), cfg.termList.sha256, "Z-Anatomy TA2.csv");

  const unpackDir = rel(cfg.unpackTo);
  const blend = path.join(unpackDir, cfg.archive.member);
  if (!existsSync(blend)) {
    mkdirSync(unpackDir, { recursive: true });
    execFileSync(
      "unzip",
      ["-q", "-o", rel(cfg.archive.path), cfg.archive.member, "-d", unpackDir],
      { stdio: "inherit" },
    );
  }

  const blender = process.env.BLENDER ?? "blender";
  const rawDir = rel(`.cache/raw/${SPECIES}`);
  mkdirSync(rawDir, { recursive: true });
  const idMapFile = rel("assets-pipeline/mappings/z-anatomy-ids.yaml");
  let idMap: IdMap = existsSync(idMapFile)
    ? ((parse(readFileSync(idMapFile, "utf8")) as IdMap | null) ?? {})
    : {};
  const ta2 = parseTa2(readFileSync(rel(cfg.termList.path), "utf8"));

  for (const [system, sc] of Object.entries(cfg.systems)) {
    if (systemArg && systemArg !== system) continue;
    const glb = path.join(rawDir, `${system}.glb`);
    const json = path.join(rawDir, `${system}.source.json`);
    console.log(`Exporting "${sc.collection}" with Blender…`);
    rmSync(glb, { force: true });
    rmSync(json, { force: true });
    execFileSync(
      blender,
      [
        "-b",
        "--factory-startup",
        "--disable-autoexec",
        // Make Python errors fail the run (Blender otherwise exits 0 and stale output would be used).
        "--python-exit-code",
        "1",
        blend,
        "--python",
        rel("assets-pipeline/blender/export_system.py"),
        "--",
        "--collection",
        sc.collection,
        "--glb",
        glb,
        "--json",
        json,
        // Low-poly meshes get smooth subdivision levels (ADR 0006, 0007). Env overrides for measuring.
        "--subdivide-below",
        process.env.SUBDIVIDE_BELOW ?? String(sc.subdivide?.below ?? 0),
        "--subdivide-twice-below",
        process.env.SUBDIVIDE_TWICE_BELOW ?? String(sc.subdivide?.twiceBelow ?? 0),
        "--smooth-angle",
        process.env.SMOOTH_ANGLE ?? String(sc.subdivide?.angularAbove ?? 0),
        "--smooth-max-tris",
        process.env.SMOOTH_MAX_TRIS ?? String(sc.subdivide?.angularMaxTris ?? 0),
        "--smooth-names",
        JSON.stringify(sc.subdivide?.alsoSmooth ?? []),
        ...(sc.merge ? ["--merge-spec", JSON.stringify(sc.merge)] : []),
        ...(sc.curves ? ["--curve-spec", JSON.stringify(sc.curves)] : []),
        ...(sc.splitCurves ? ["--split-curves", JSON.stringify(sc.splitCurves)] : []),
        ...(sc.splitMeshes
          ? ["--split-meshes", JSON.stringify(await resolveSplitPlanes(sc.splitMeshes, rawDir))]
          : []),
        ...(sc.rename ? ["--rename", JSON.stringify(sc.rename)] : []),
        ...(sc.mirrorFrom ? ["--mirror-from", JSON.stringify(sc.mirrorFrom)] : []),
      ],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
    const exported = JSON.parse(readFileSync(json, "utf8")) as {
      objects: SourceObject[];
      skipped?: { name: string; type: string; reason: string; parents: string[] }[];
    };
    const objects = exported.objects;
    // Objects the exporter skipped, limited to this system's part of the collection (owner review
    // C4, 2026-12-24). Label texts and anchors are counted; everything else is listed by name.
    const inScope = (p: string[]) =>
      sc.onlyUnderRoot
        ? p.includes(sc.rootGroup) || (sc.extraRoots ?? []).some((g) => p.includes(g))
        : sc.rootName
          ? p.includes(sc.rootName)
          : true;
    const skipped = (exported.skipped ?? []).filter((x) => inScope(x.parents));
    const skippedLabels = skipped.filter((x) => x.reason.startsWith("label"));
    const skippedOther = skipped.filter((x) => !x.reason.startsWith("label"));
    // Named regions: centre and radius from where the two meshes meet in the export.
    const regions: NonNullable<Parameters<typeof importSystem>[2]["regions"]> = [];
    if (sc.regions?.length) {
      const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(glb);
      const otherDocs = new Map<string, Awaited<ReturnType<NodeIO["read"]>>>();
      for (const r of sc.regions)
        if (r.otherExport && !otherDocs.has(r.otherExport))
          otherDocs.set(
            r.otherExport,
            await new NodeIO()
              .registerExtensions(ALL_EXTENSIONS)
              .read(path.join(rawDir, `${r.otherExport}.glb`)),
          );
      const verts = (name: string, from = doc) => {
        const names = name.split("|");
        const out: number[] = [];
        for (const n of from.getRoot().listNodes()) {
          const sn = (n.getExtras() as { sourceName?: string }).sourceName ?? "";
          if (!names.includes(sn) || !n.getMesh()) continue;
          const wm = n.getWorldMatrix();
          for (const p of n.getMesh()!.listPrimitives()) {
            const a = p.getAttribute("POSITION")!;
            const v = [0, 0, 0];
            for (let i = 0; i < a.getCount(); i++) {
              a.getElement(i, v);
              for (let c = 0; c < 3; c++)
                out.push(wm[c]! * v[0]! + wm[4 + c]! * v[1]! + wm[8 + c]! * v[2]! + wm[12 + c]!);
            }
          }
        }
        if (!out.length) throw new Error(`Region host "${name}" not found in ${glb}`);
        return out;
      };
      for (const r of sc.regions) {
        const other = r.otherExport ? otherDocs.get(r.otherExport)! : doc;
        const sphere = contactSphere(verts(r.between[0]), verts(r.between[1], other), {
          ...(r.contact ? { contact: r.contact } : {}),
          ...(r.hostOnly ? { onlyA: true } : {}),
        });
        if (!sphere) throw new Error(`Region "${r.name}": ${r.between.join(" and ")} don't meet`);
        const round = (v: number) => Math.round(v * 1e4) / 1e4;
        console.log(
          `  region ${r.name}: centre (${sphere.center.map((v) => v.toFixed(3)).join(", ")}), radius ${(sphere.radius * 1000).toFixed(0)} mm, ${sphere.points} contact vertices`,
        );
        regions.push({
          name: r.name,
          of: r.hostOnly ? [r.between[0]] : [...r.between],
          center: sphere.center.map(round) as [number, number, number],
          radius: round(sphere.radius),
          ...(r.synonyms ? { synonyms: r.synonyms } : {}),
        });
      }
    }
    const result = importSystem(
      objects,
      ta2,
      {
        speciesPrefix: "hs",
        systemId: sc.zoatomySystem,
        rootGroup: sc.rootGroup,
        ...(sc.extraRoots ? { extraRoots: sc.extraRoots } : {}),
        ...(sc.categoryRules ? { categoryRules: sc.categoryRules } : {}),
        ...(sc.partPresets ? { partPresets: sc.partPresets } : {}),
        ...(sc.depthLayer ? { depthLayer: sc.depthLayer } : {}),
        ...(sc.shortLabels ? { shortLabels: sc.shortLabels } : {}),
        ...(sc.rootName ? { rootName: sc.rootName } : {}),
        ...(sc.rootParent ? { rootParent: sc.rootParent } : {}),
        ...(sc.groupIdNamespace ? { groupIdNamespace: sc.groupIdNamespace } : {}),
        ...(sc.excludeGroups ? { excludeGroups: sc.excludeGroups } : {}),
        ...(sc.keepGroups ? { keepGroups: sc.keepGroups } : {}),
        ...(sc.onlyUnderRoot ? { onlyUnderRoot: true } : {}),
        ...(sc.adopt ? { adopt: sc.adopt } : {}),
        ...(regions.length ? { regions } : {}),
        ...(sc.notes ? { notes: sc.notes } : {}),
        ...(sc.synonyms ? { synonyms: sc.synonyms } : {}),
        ...(sc.displayNames ? { displayNames: sc.displayNames } : {}),
        ...(sc.alsoSystems ? { alsoSystems: sc.alsoSystems } : {}),
        ...(sc.externalIds ? { externalIds: sc.externalIds } : {}),
        ...(sc.presetByName ? { presetByName: sc.presetByName } : {}),
        ...(sc.depthLayers ? { depthLayers: sc.depthLayers } : {}),
        chunks: sc.chunks,
        exclude: [...cfg.exclude, ...(sc.exclude ?? [])],
        sources: { names: "z-anatomy", ta2: "ta2-z-anatomy" },
      },
      idMap,
    );
    const keptNames = new Set(
      Object.values(result.chunks).flatMap((nodes) => nodes.map((n) => n.sourceName)),
    );
    idMap = result.idMap;

    const contentDir = rel(`content/species/${SPECIES}`);
    mkdirSync(path.join(contentDir, "structures"), { recursive: true });
    mkdirSync(path.join(contentDir, "relations"), { recursive: true });
    writeFileSync(
      path.join(contentDir, "structures", `${system}.yaml`),
      header(`${system} structures`) + stringify(result.structures, { lineWidth: 0 }),
    );
    writeFileSync(
      path.join(contentDir, "relations", `${system}.yaml`),
      header(`${system} relations`) + stringify(result.relations, { lineWidth: 0 }),
    );
    writeFileSync(
      path.join(rawDir, `${system}.chunks.json`),
      JSON.stringify(
        {
          registryId: cfg.registryId,
          partPresets: sc.partPresets ?? {},
          fibers: sc.fibers ?? false,
          weldNormals: sc.weldNormals ?? false,
          ...(sc.smoothNormals ? { smoothNormals: sc.smoothNormals } : {}),
          ...(sc.lod ? { lod: sc.lod } : {}),
          ...(sc.lite ? { lite: sc.lite } : {}),
          ...(sc.innerWall ? { innerWall: sc.innerWall } : {}),
          chunks: result.chunks,
        },
        null,
        2,
      ),
    );

    const s = result.stats;
    const summary = [
      `# Import summary: ${SPECIES} / ${system}`,
      "",
      `Source: Z-Anatomy commit \`${cfg.commit.slice(0, 7)}\`, collection "${sc.collection}".`,
      "",
      `- Meshes imported: ${s.meshes} (${objects
        .filter((o) => keptNames.has(o.name))
        .reduce((n, o) => n + o.tris, 0)
        .toLocaleString("en")} triangles before optimization)`,
      `- Groups: ${s.groups} from the source hierarchy, plus ${s.pairGroups} left/right pair groups`,
      `- Structures with a TA2 Latin name: ${s.ta2Matched} of ${result.structures.length}`,
      `- part_of relations (mesh parented to mesh in the source): ${result.relations.length}`,
      `- Not watertight: ${objects.filter((o) => keptNames.has(o.name) && o.nonManifoldEdges > 0).length} meshes`,
      "",
      "## Excluded",
      "",
      ...(result.excluded.length
        ? result.excluded.map((e) => `- ${e.name}: ${e.reason}`)
        : ["- none"]),
      "",
      "## Skipped by the exporter (no surface to export)",
      "",
      `- Labels: ${skippedLabels.filter((x) => x.reason === "label text").length} texts, ${skippedLabels.filter((x) => x.reason === "label anchor").length} anchors`,
      ...(skippedOther.length
        ? skippedOther.map((x) => `- ${x.name} (${x.type}): ${x.reason}`)
        : ["- nothing else"]),
      "",
      "## Names without a TA2 match (no Latin name shown)",
      "",
      ...s.ta2Unmatched.map((n) => `- ${n}`),
      "",
    ].join("\n");
    writeFileSync(rel(`assets-pipeline/reports/${SPECIES}.${system}.import.summary.md`), summary);
    console.log(
      `Imported ${system}: ${s.meshes} meshes, ${s.groups} groups, ${s.pairGroups} pairs, TA2 ${s.ta2Matched}/${result.structures.length}, excluded ${result.excluded.length}, skipped ${skippedOther.length} (+${skippedLabels.length} labels)`,
    );
  }

  mkdirSync(path.dirname(idMapFile), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(idMap).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(
    idMapFile,
    "# Z-Anatomy source key → Zoatomy structure ID (D-08). Append-only: IDs are permanent once assigned.\n" +
      stringify(sorted, { lineWidth: 0 }),
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
