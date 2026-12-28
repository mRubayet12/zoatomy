# ADR 0008: Muscular system import, per-part materials and lazy system loading

- **Status:** Accepted (Phase 3, first slice)
- **Date:** 2026-12-18

## Context

Phase 3 adds systems beyond the skeleton. Z-Anatomy's "4: Muscular system" collection has 669
visible meshes (2.65 M triangles after smoothing) under two top-level groups: "Muscular system.g"
and "Fasciae.g". It also holds bursae, tendon sheaths and some ligaments and retinacula, and 474
meshes have two materials (a muscle belly and its tendon).

## Decisions

- **Hierarchy as in the source.** "Fasciae.g" becomes a group under `hs.sys.muscular`
  (`extraRoots`). Bursae, sheaths, ligaments and retinacula stay where Z-Anatomy files them; this
  is flagged for the owner's anatomy review, not moved from memory.
- **Category and preset come from the source's material assignment** (`categoryRules` in
  `assets-pipeline/sources/z-anatomy.yaml`), the source author's tissue classification:
  - `Bursa` → bursa; `Articular capsule` (used for tendon sheaths) → sheath; both use the
    `synovial` preset.
  - `Fascia` → fascia; `Ligament` → ligament; `Tendon` → tendon; `Cartilage` → cartilage.
  - Everything else → muscle.
  - IDs: `hs.muscle.<name>[.l|.r]`, with a trailing "muscle" dropped (e.g. `hs.muscle.lateral-rectus.l`).
- **Per-part presets:** a mesh part whose source material is listed in `partPresets` (Tendon →
  `tendon`) carries `extras.preset` on its glTF material. The registry keeps a preset per mesh,
  so a muscle draws a red belly and a pale tendon. The schema is unchanged: a structure still has
  one preset (its main tissue).
- **Depth layers only where the source says so:** groups whose labels start with "Superficial "
  or "Deep ", 9 groups in all. No depth is inferred elsewhere (§12.5); the rest is open for review.
- **Smoothing:** one Catmull-Clark level below 800 triangles (muscles are larger than bones, so
  a lower threshold than the skeleton's 1,600).
- **Chunks by region:** head–neck 2.0 MB, trunk 4.9 MB, upper limb 1.8 MB, lower limb 3.2 MB.
  Each is under 8 MB; the system is 11.9 MB in total (≤ 25 MB).
- **Lazy loading (FR-SYS-07):** `defaultVisible: false` on a system keeps it out of the default
  scene. Chunks load when a system is needed: shown, or with a node shown, selected or isolated
  (`state/chunkDemand.ts`). Progress shows in the system row and in the viewport bar.
- **Default-hidden nodes:** `defaultHiddenNodes` (data) hides the fasciae at start, because they
  wrap the muscles like a shell. They can be shown from the tree or with Show all.

## Measurements (M4, DPR 2, High)

| Scene                               | Triangles | Draw calls | p95 vsync | True cost p95 |
| ----------------------------------- | --------- | ---------- | --------- | ------------- |
| Default (skeleton)                  | 1.34 M    | 273        | 17.3 ms   | 6.6 ms        |
| Skeleton + muscles (fasciae hidden) | 3.77 M    | **866**    | 18.0 ms   | about 8 ms    |

The default scene is unchanged (5.98 MB download). With muscles on, **draw calls exceed the 800
budget.** Frame time is fine on the M4, but draw calls cost more on the reference M1 Air and on
tablets. That is the next Phase 3 task (§8.3 item 4: `BatchedMesh`), and the owner has been told.
