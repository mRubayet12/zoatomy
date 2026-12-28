> **About this file:** the product specification Zoatomy was built from, written as the working
> contract for Claude Code (the AI coding assistant used to build it). Decisions are dated; the
> design records are in `docs/adr/`. Internal progress notes are not part of this repository.

# CLAUDE.md — Zoatomy, an interactive 3D anatomy atlas

> **Status:** Phases 0–3 done (Phase 3 signed off by the owner on 2026-12-19). **Build complete for now** (owner, 2026-12-27, after review 13; the real-device checks have not been done); all 11 systems are in and approved (2026-12-24), plus ligaments and joint capsules (2026-12-26); labels, the Attributions page, one-plane cross-sections, the exploded view (by body region), our own tree (system → body region → structure), muscle relations and 56 descriptions are built. Launch scope decided by the owner on 2026-12-26 (§9). See `docs/PROGRESS.md` and `docs/road-to-launch.md`.
> **Audience:** Claude Code. Read this file in full before starting work. It is the main source of truth for what we are building and the standards it must meet.
> **Last revised:** 2026-12-27 (rev 24: owner review 13: the eyeballs show with the skin (species `alsoShows`); left/right parts show their pair group's description; six parts the source names without a side paired by position; kidney note shortened; the ear sliver left as a source limit (ADR 0046); rev 23: owner review 12: publishing is for later; no code licence (MIT file and claims removed, GPL-3.0 not applied); intrarenal vessels dropped; descriptions approved with five edits; zoom toward the pointer (FR-CAM-02); tests wait for the app's `data-settled` state (ADR 0045); rev 22: owner review 11: TA2 blocker resolved by owner decision, not legal advice; D-09 revised (no "Draft" badge, a plain not-reviewed / not-medical-advice notice); source code to be published at launch from a fresh one-commit copy (licence still to choose: GPL-3.0 recommended); reversed muscle attachments shown under a neutral "Attachments" heading; CI fix, WebKit view cube, paired labels, heart mitral leaflet (ADR 0044); rev 21: owner review 10: launch scope (no second or third cutting plane, no peel control, no analytics, no offline use for launch; repository private at launch, website published; no code licence chosen yet), our own tree system → body region → structure (FR-NAV-05), muscle relations from Z-Anatomy and descriptions adapted from Wikipedia, cross-browser e2e, licence self-check and third-party notices, accessibility fixes, launch files (ADR 0043); rev 20: owner review 9: the build without TA2 codes and with our own tree order is the only build, the importers write no TA2 codes (ADR 0041); head behind opaque skin and the zonular fibres not drawn in the normal view, sacrococcygeal symphysis, smoother disc shading, cut and exploded-view framing, selection history, multi-select and parent picking (ADR 0042); rev 19: owner review 8: menisci, labra, articular discs and pubic symphysis with the skeleton, ligaments and joint capsules as their own systems (ADR 0039); body regions and the exploded view by region (ADR 0040); TA2 fallback build without TA2 codes (ADR 0041); cross-section outlines only where their fill is on top, sagittal cut starting off the midline, straight and occipital sinuses left out of cuts; labels by on-screen share; rev 18: intervertebral discs, uncovered toes fixed, opaque skin drawn in front (ADR 0036–0037), TA2.csv rows after 7112 not used, cross-section fills for open meshes, outlines, drag mode, exploded view (ADR 0038), labels off the anatomy, FIPAT's TA2 terms; rev 17: Z-Anatomy duct on both sides, label columns and groups, TA2 fallback, one-plane cross-sections (ADR 0035); rev 16: urethra and ductus deferens final, containment and placement checks, faint context and minimum node size, labels (ADR 0034), Attributions page (ADR 0033); rev 15: HuBMAP seminal glands and ejaculatory ducts, dark eye interior, Phase 4 systems wrap-up; rev 14: HuBMAP prostate, endocrine and lymphatic systems, ADR 0028–0029; rev 13: male reproductive system from Z-Anatomy, body stated as adult male, female body a future project (D-07), ADR 0027; rev 12: ambient occlusion removed, ADR 0025; rev 11: digestive system source decided (D-10 addendum), urinary from HuBMAP, respiratory from Z-Anatomy; rev 10: D-02, D-07, D-09 decided, brain source, public GitHub repo with CI; rev 9: High-tier AO limited to ≤ about 2 M visible triangles, Phase 3 signed off, manual checks moved to the pre-launch checklist; rev 8: desktop default scene download 11 MB; rev 7: viewport minimum 50 %, sidebar up to 480 px; rev 6: phone download budget 6.5 MB, D-05 decided, Phase 2 closed)
>
> Where this document says **OPEN DECISION**, the product owner has not decided yet. Don't invent an answer. Build so the decision stays open (behind an interface, a config flag, or a placeholder that is easy to swap), and raise it with the owner when it blocks you. All open decisions are collected in §13.

---

## Table of contents

1. Product overview and vision
2. Core features and functional requirements
3. UI/UX requirements and interaction behavior
4. Technical architecture and technology stack
5. Project structure and code organization
6. 3D rendering and anatomical asset requirements
7. Anatomical data architecture
8. Performance requirements and optimization strategy
9. Development phases and priorities
10. Testing and quality requirements
11. Coding conventions and architectural guidelines
12. How Claude Code should approach implementation
13. Open decisions register
14. Appendix A: Anatomical asset source research
15. Appendix B: Glossary

---

## 1. Product overview and vision

### 1.1 What we are building

**Zoatomy** is a browser-based, interactive **3D atlas of anatomy**. The 3D model is the product. Every screen, panel and control exists to support exploring the model. This is not a content website with a model embedded in it.

The first release covers **adult human anatomy only**. The architecture must allow other species (dog, cat, horse, birds, others) to be added later as **data and assets**, without rewriting the application.

### 1.2 Product principles (in priority order)

When requirements conflict, the higher principle wins.

1. **Anatomical accuracy.** Wrong anatomy is a defect, not a cosmetic issue. Names, positions, hierarchy and relationships must come from a cited source.
2. **Visual quality.** It should look like professional medical visualization software. Don't trade visual quality for more features.
3. **Smooth, intuitive interaction.** 60 fps on the reference desktop. Every input gets immediate visible feedback. Camera moves are animated, never jumps.
4. **Clarity over feature count.** A new user should be able to rotate, select and learn about a structure in under 30 seconds with no instructions. Advanced tools are available but out of the way.
5. **Extensibility without overengineering.** Build the seams needed for multiple species and more content (§7). Don't build speculative infrastructure (accounts, CMS, microservices) until a phase calls for it.

### 1.3 Target users

- Students of medicine, nursing, physiotherapy, sports science, veterinary medicine (later) and related fields.
- Educators who want to show anatomy in class.
- Curious non-specialists. The UI must work for them, so show common names next to scientific names.

**DECIDED D-01 (2026-12-18):** The product is **free to use**, with no paid tiers, no ads and no accounts. It is a non-commercial project. See §1.5 for the budget rule that follows from this.

### 1.4 Explicit non-goals and constraints

These are hard rules for every phase:

- **No AI features.** No AI-generated explanations, no chatbot, no LLM calls at runtime. Descriptive content is written or licensed by people and cited.
- **No social features or gamification.** No comments, likes, sharing feeds, points, badges, streaks or leaderboards. (A plain "copy link to this view" is fine. It is a navigation feature, not a social one.)
- **No low-quality placeholder anatomy as the foundation.** During early development a temporary model may be used only to build and test the pipeline. It must be clearly marked as such (§6.9) and must not ship.
- **Every third-party asset must have a license compatible with the intended use**, recorded in the asset registry (§6.8). No asset enters the repository without a license record.
- **Desktop first.** Tablet and mobile must work, but the desktop experience is what we polish first.
- **Zero budget.** See §1.5.

### 1.5 Budget: zero, except the domain name

The owner will pay for **one thing only: the domain name**. Everything else must be free, permanently, at the scale of a popular free educational site. This is a hard rule, at the same level as the constraints in §1.4.

- **Never** add a dependency, service, API, asset, font, icon set or tool that costs money, needs a credit card on file, or has a free tier that we are likely to outgrow. If a free tier exists, check what happens at the limit: a service that silently starts billing is not allowed; one that stops serving until next month is acceptable only for non-critical extras (and must be listed in §4.8).
- **No paid 3D assets and no commissioned artists.** All anatomy comes from openly licensed sources (Appendix A), improved by our own work in Blender.
- **No backend, no database, no server costs.** The whole product is static files.
- **Hosting:** Cloudflare Pages free plan (§4.8). Alternatives on the same rule: GitHub Pages, Netlify free.
- **Code, CI and asset storage:** a public GitHub repository (free Actions minutes for public repos, free Releases for large files).
- **Monitoring and analytics:** none by default. If wanted, only free, cookieless options with no billing (Cloudflare Web Analytics; browser error reports logged to the console only).
- **Design work happens inside the project.** Use open-license fonts (e.g. Inter, SIL OFL), icons (e.g. Lucide, ISC) and HDRIs (Poly Haven, CC0).
- When in doubt whether something costs money, **ask the owner before adding it**.

### 1.6 Local disk limit (20 GB) and installed-software log

**Hard limit: the whole project must use no more than 20 GB of disk on the owner's computer.** That includes the repository, Git history, Git LFS objects, `node_modules` and the pnpm store, Blender source files, downloaded source models, intermediate pipeline output, built GLBs, test baselines, caches, and the tools installed for this project (Blender, Playwright browsers, etc.).

Expected size (estimate, to be measured): code and content < 50 MB; JavaScript dependencies 300–500 MB; Playwright browsers about 1 GB; Blender about 1 GB; Blender sources 2–10 GB; downloaded source models 1–3 GB; built GLBs for visitors 50–150 MB. That leaves headroom, but only if large intermediates are cleaned up.

Rules:

- **Working budget: 16 GB.** Treat 16 GB as the practical ceiling, so there is room for spikes. If usage passes 16 GB, stop adding data and tell the owner.
- **Measure it.** Add a `pnpm disk:report` script that prints the size of each area above (repo, `.git` and LFS, `node_modules`, pnpm store for this project, `assets-source/`, downloads, pipeline output, caches, Playwright browsers) and the total. Run it at the end of every phase and after any asset import, and put the numbers in the phase summary.
- **Downloaded source models** go in one git-ignored folder (`assets-downloads/`). After a source is imported into our Blender files, keep only what is needed to reproduce the import (the original archive or a URL plus checksum), and delete unpacked copies.
- **Pipeline intermediates** go in a git-ignored `.cache/` or `assets-pipeline/out/` folder, and `pnpm assets:clean` deletes them. Keep only the latest built version of the chunks locally; older versions live in GitHub Releases.
- **Blender sources:** one `.blend` file per system (or region for big systems), saved with compression on, no packed duplicate textures, no unused data blocks (purge before saving). Don't keep numbered backup copies (`.blend1`, `.blend2`); turn off Blender's "Save Versions" for this project or delete them in `assets:clean`.
- **Textures:** keep source textures at most 4K, in PNG or high-quality JPEG; never commit uncompressed TIFF/EXR unless needed and approved.
- **Tests:** install only the Playwright browsers actually used (Chromium locally; Firefox and WebKit in CI only, unless the owner wants them locally). Visual baselines are small PNGs at fixed size.
- **Git history:** don't commit large binaries outside LFS. Run `git lfs prune` regularly.
- **One pnpm store:** use pnpm's shared content-addressed store so dependencies aren't duplicated.

**Installed-software log (`INSTALLED.md`, required).** Claude Code must keep a file named `INSTALLED.md` at the repo root, updated **in the same step as every install or uninstall**. It lists everything installed for this project, outside or inside the repo:

- **System-level tools** (e.g. Node.js, pnpm, Blender, Git LFS, wrangler if installed globally, Python packages for the pipeline), with version, install method (installer, Homebrew, winget, apt, npm global…), install location, approximate disk size, why it is needed, and **exact steps to uninstall it**, including leftover folders and caches to delete.
- **Project dependencies:** a short note that they are listed in `package.json` / `pnpm-lock.yaml` (and `requirements.txt` for Python) and are removed by deleting `node_modules` and running `pnpm store prune`. Add a line for any dependency that installs something outside the project (e.g. Playwright browsers into a user cache folder), with how to remove it.
- **Downloaded data and caches outside the repo** (Playwright browser cache, pnpm store, Blender add-ons or app templates, any model downloads), with their paths and how to delete them.
- A final section, **"Remove everything"**: one ordered checklist that uninstalls every tool and deletes every folder created for this project, returning the computer to how it was before. Note anything the owner may have already had before the project (e.g. Node.js) so they can choose to keep it.

Use this table format:

```markdown
| Tool | Version | Installed with | Location | Size | Why | How to uninstall |
|------|---------|----------------|----------|------|-----|------------------|
| Blender | 4.x.x | Official installer | /Applications/Blender.app | ~1 GB | Asset pipeline | Delete the app; delete ~/Library/Application Support/Blender/4.x |
```

The owner uses **macOS** (D-15, decided). Give macOS uninstall steps only, with real macOS paths (e.g. `~/Library/Caches/ms-playwright`, `~/Library/Application Support/Blender/`, `~/Library/pnpm/store`), and say whether each tool was installed with Homebrew (`brew uninstall …`), an official installer, or npm. Prefer Homebrew or official installers that are easy to remove cleanly. **Never install anything globally when a project-local install works.**

---

## 2. Core features and functional requirements

Each requirement has an ID (`FR-…`) so tests, issues and commits can refer to it. **Priority:** P0 is the MVP (Phase 1–3), P1 is the first full release (Phase 4–5), P2 is later.

### 2.1 Viewport and camera

| ID | Requirement | Priority |
|---|---|---|
| FR-CAM-01 | Orbit the model freely around a target point, with no gimbal lock at the poles (use a trackball-style or a clamped-orbit control chosen in Phase 1; see §3.3). | P0 |
| FR-CAM-02 | Smooth zoom (mouse wheel, trackpad pinch, touch pinch) with damping. Zoom moves toward the cursor position, not only the screen center. **Done (owner review 12, ADR 0045):** the surface point under the pointer (or between two fingers) stays there and becomes the orbit point; two fingers pan while pinching; `+`/`-` zoom to the centre. Minimum and maximum distance are clamped per scene so the camera can't enter the model by accident or lose it. | P0 |
| FR-CAM-03 | Pan (right-drag, two-finger drag on trackpad and touch, Shift+left-drag). | P0 |
| FR-CAM-04 | Reset camera to the default view (button and `Home` key / `R`). Animated. | P0 |
| FR-CAM-05 | Predefined views: anterior, posterior, left lateral, right lateral, superior, inferior. Animated transitions. Keyboard shortcuts `1`–`6`. Views are defined in anatomical coordinates (§6.3), so they work for any model with a correct orientation. | P0 |
| FR-CAM-06 | Focus on a selection: frame the selected structure's bounding sphere with padding, animate the camera to it, and set the orbit target to its center. Double-click a structure or press `F`. | P0 |
| FR-CAM-07 | All camera transitions use eased animation (default 600–900 ms, scaled by distance, ease-in-out cubic). User input during an animation cancels it immediately. | P0 |
| FR-CAM-08 | Respect `prefers-reduced-motion`: transitions become instant or very short cross-fades. | P0 |
| FR-CAM-09 | Optional orthographic camera toggle for "textbook" views. | P2 |

### 2.2 Systems and layers

| ID | Requirement | Priority |
|---|---|---|
| FR-SYS-01 | The human model groups structures into these systems: skeletal, muscular, nervous, cardiovascular, respiratory, digestive, urinary, reproductive, lymphatic, integumentary, endocrine. | P0 (data model), assets per phase (§9) |
| FR-SYS-02 | Each system can be shown or hidden on its own. Any combination of systems can be shown at once. | P0 |
| FR-SYS-03 | Toggling systems never changes the camera, the selection (unless the selected structure is hidden, see FR-SEL-07) or other state. Example: show only the skeleton, add muscles, add cardiovascular, and the view stays where it is. | P0 |
| FR-SYS-04 | Per-system opacity slider (0–100 %). At 0 % the system is treated as hidden (not raycast, not drawn). | P0 |
| FR-SYS-05 | Visibility and opacity can also be set for any node of the hierarchy (a region, a group, or one structure), not only whole systems. A child's own setting overrides its parent's. | P0 |
| FR-SYS-06 | A structure that belongs to more than one system (example: the diaphragm is muscular and respiratory) is shown if **any** of its systems is shown, unless the structure itself is explicitly hidden. This rule must be documented in the UI help. | P0 |
| FR-SYS-07 | Systems load lazily. Toggling on a system that has not loaded shows a loading state in the layer control and in the viewport, and the rest of the app stays interactive. | P0 |
| FR-SYS-08 | Presets: saved combinations of system visibility and opacity, for example "Skeleton only", "Skeleton + muscles", "Internal organs", "Superficial to deep". Defined in data, not code. | P1 |
| FR-SYS-09 | "Peel" control: step through anatomical depth (skin → superficial muscles → deep muscles → organs → skeleton). Requires per-structure depth layer data (§7). | P1 — **not for launch** (owner, 2026-12-26): most muscles have no depth layer in the source |

### 2.3 Selection, highlighting and isolation

| ID | Requirement | Priority |
|---|---|---|
| FR-SEL-01 | Clicking (or tapping) a visible structure selects it. Only visible, non-transparent-below-threshold structures are pickable (threshold default: opacity ≥ 0.25). | P0 |
| FR-SEL-02 | Hovering a structure on pointer devices shows a subtle hover highlight and a small tooltip with its name, after a 150 ms delay. No hover state on touch. | P0 |
| FR-SEL-03 | The selected structure gets a clear highlight that is visible from any angle and on any background color: a screen-space outline plus a gentle tint. It must not change the structure's shape or hide its texture. | P0 |
| FR-SEL-04 | Selecting a structure opens the information panel (§2.5) and reveals it in the navigation tree (expand ancestors, scroll into view). | P0 |
| FR-SEL-05 | Clicking empty space or pressing `Esc` clears the selection. Dragging to rotate must never count as a click (use a movement threshold of about 4 px and 250 ms). | P0 |
| FR-SEL-06 | Multi-select with `Ctrl/Cmd+click`. Multi-selection can be isolated, hidden or focused as a group. | P1 |
| FR-SEL-07 | If the selected structure becomes hidden through a layer toggle, keep it selected in the panel but show a "hidden" indicator with a one-click "show" action. | P0 |
| FR-SEL-08 | **Isolate:** hide everything except the selection (and optionally keep a faint "ghost" context of the rest at about 8 % opacity, which the user can turn off). `I` key. | P0 |
| FR-SEL-09 | **Hide selected:** `H` key. **Show all:** `Shift+H`. | P0 |
| FR-SEL-10 | Isolation is reversible: "Exit isolation" returns to exactly the previous visibility state. | P0 |
| FR-SEL-11 | Selecting a hierarchy node that is not a single mesh (example: "Skull") selects all its descendant structures as one group for highlight, focus and isolation. | P0 |
| FR-SEL-12 | Picking granularity setting: when clicking, select the leaf structure (default) or its parent group. `Alt+click` selects the parent once. | P1 |

### 2.4 Hierarchical navigation

| ID | Requirement | Priority |
|---|---|---|
| FR-NAV-01 | A tree in the sidebar shows the anatomical hierarchy, for example *Skeletal system → Axial skeleton → Skull → Cranium → Frontal bone*. The tree is generated from data (§7), not hard-coded. | P0 |
| FR-NAV-02 | Each tree node has: expand/collapse, visibility toggle, opacity (in an overflow menu), and select-on-click. | P0 |
| FR-NAV-03 | The tree is virtualized. It must stay smooth with 5,000+ nodes. | P0 |
| FR-NAV-04 | Breadcrumb in the information panel shows the selected structure's path. Each segment is clickable. | P0 |
| FR-NAV-05 | Alternative groupings: by system (default) and by body region (head, neck, thorax, abdomen, pelvis, upper limb, lower limb, back). The same structure appears in both views. | P1 — **done as one tree** (owner review 10, 2026-12-26): system → body region → structure, regions from the pipeline (ADR 0040, 0043); no "back" region (known gap) |
| FR-NAV-06 | Laterality is explicit: paired structures exist as separate left and right entries (e.g. "Femur (left)"), grouped under a shared parent ("Femur"). | P0 |

### 2.5 Information panel

| ID | Requirement | Priority |
|---|---|---|
| FR-INFO-01 | Shows: preferred English name, Latin/TA2 name, common synonyms, system(s), region, laterality, breadcrumb path. | P0 |
| FR-INFO-02 | Shows a short description and key facts where content exists. Missing content shows "No description yet", never invented text. | P0 (structure), content per phase |
| FR-INFO-03 | Related structures (§2.7) as clickable chips, grouped by relationship type. | P0 for parent/child/siblings, P1 for typed relations |
| FR-INFO-04 | Actions: Focus, Isolate, Hide, Show in tree, Copy link. | P0 |
| FR-INFO-05 | Content sources and asset attribution are visible for every structure (small "Sources" disclosure). | P0 |
| FR-INFO-06 | Collapsible. On narrow screens it becomes a bottom sheet. | P0 |

### 2.6 Search

| ID | Requirement | Priority |
|---|---|---|
| FR-SRCH-01 | Search box with `Ctrl/Cmd+K` or `/` to focus. | P0 |
| FR-SRCH-02 | Matches preferred name, Latin name, synonyms and common names. Case-insensitive, diacritics-insensitive, typo-tolerant (fuzzy), prefix matching. | P0 |
| FR-SRCH-03 | Results show name, system, and laterality. Arrow keys move through results, Enter selects. | P0 |
| FR-SRCH-04 | Choosing a result: makes the structure visible if hidden (loading its system if needed), selects it, focuses the camera on it, and reveals it in the tree. | P0 |
| FR-SRCH-05 | Hovering or arrowing through a result previews it with a highlight in the viewport, without moving the camera. | P1 |
| FR-SRCH-06 | Search runs client-side over a prebuilt index (§7.6). Results appear within 50 ms of typing on the reference desktop. | P0 |

### 2.7 Related structures

| ID | Requirement | Priority |
|---|---|---|
| FR-REL-01 | Hierarchy relations (parent, children, siblings) are always available. | P0 |
| FR-REL-02 | Typed anatomical relations, stored as data: `articulates_with` (bones), `origin` / `insertion` (muscles to bones), `innervated_by` (muscle to nerve), `supplied_by` / `drained_by` (structure to vessel), `continuous_with`, `part_of`, `contains`, `adjacent_to`. | P1 |
| FR-REL-03 | Navigating to a related structure selects and focuses it with an animated camera move, making it visible if needed. A back/forward history (`Alt+←` / `Alt+→`) is kept for selections. | P1 |
| FR-REL-04 | Optionally highlight all related structures of one type at once (e.g. "show all muscles innervated by the femoral nerve"). | P2 |

### 2.8 Exploration tools

Priorities are set by value versus implementation cost.

| ID | Feature | Value | Cost | Priority | Notes |
|---|---|---|---|---|---|
| FR-EXP-01 | Predefined views | High | Low | P0 | See FR-CAM-05. |
| FR-EXP-02 | Focus mode | High | Low | P0 | See FR-CAM-06. |
| FR-EXP-03 | Smooth transitions | High | Low | P0 | See FR-CAM-07. |
| FR-EXP-04 | Search with highlight | High | Medium | P0 | See §2.6. |
| FR-EXP-05 | Transparency mode | High | Medium | P0 | Per-layer opacity (FR-SYS-04) plus a one-click "X-ray" mode that makes all systems except the selected one semi-transparent. Needs correct transparency sorting (§6.6). |
| FR-EXP-06 | Labels | High | Medium | P1 | Labels for the selection and, optionally, for all visible structures of a group. Leader lines, collision avoidance, hidden when occluded or when too many overlap. Max 40 labels on screen. |
| FR-EXP-07 | Cross-section | High | High | P1 | Up to three clipping planes, aligned to sagittal, coronal and transverse (axial) planes by default, draggable with a gizmo and a slider, with **solid capped cut faces** (§6.7). Option to clip only some systems. **Launch: one plane** (owner, 2026-12-26: no second or third plane for launch). |
| FR-EXP-08 | Exploded view | Medium-high | High | P1 | Slider 0–100 % moves structures outward along precomputed explode vectors (§6.5). Scope: whole scene or the current selection's group. Animated, reversible. |
| FR-EXP-09 | Related-structure navigation | Medium | Medium (mostly data work) | P1 | See §2.7. |
| FR-EXP-10 | Shareable view state in URL | Medium | Low | P0 | Selected structure, camera, visible systems and opacity are encoded in the URL (§4.6). |
| FR-EXP-11 | Screenshot export (PNG of the viewport, with attribution watermark) | Medium | Low | P2 | |
| FR-EXP-12 | Measurement tool (distance between two points) | Low | Medium | P2 | |

### 2.9 Multi-species readiness

| ID | Requirement | Priority |
|---|---|---|
| FR-SPC-01 | Everything in the app is scoped by a `speciesId`. In the first release it is always `homo-sapiens` and the species switcher is hidden. | P0 (architecture) |
| FR-SPC-02 | Systems, hierarchy, relations, views, presets and assets are loaded from the species' manifest (§7.2). No anatomy names, IDs, or system lists appear in UI code. | P0 |
| FR-SPC-03 | Adding a species means adding a content package (manifest + data + assets) and, at most, registering it in a species list. No changes to rendering or UI code. | P0 (verified by a test fixture species, §10.4) |
| FR-SPC-04 | Species switcher UI. | P2 |

---

## 3. UI/UX requirements and interaction behavior

### 3.1 Layout (desktop, ≥ 1280 px wide)

```
┌───────────────────────────────────────────────────────────────────────┐
│ [Logo]  [🔍 Search structures…  Ctrl+K]          [View ▾] [Tools ▾] [?]│  ← top bar, 48 px
├──────────────┬────────────────────────────────────────┬───────────────┤
│ Systems      │                                        │ Info panel    │
│ ☑ Skeletal ▸ │                                        │ Frontal bone  │
│ ☐ Muscular   │            3D VIEWPORT                 │ Os frontale   │
│ …            │       (fills all remaining space)      │ Breadcrumb…   │
│──────────────│                                        │ Description   │
│ Tree         │                                        │ Related…      │
│ (virtualized)│   [view cube]          [toolbar pill]  │ [Focus][Isol.]│
│              │                                        │               │
├──────────────┴────────────────────────────────────────┴───────────────┤
```

- The viewport always gets at least **50 %** of the window width on desktop (relaxed from 60 % on 2026-12-18 so the owner can widen the sidebar on a 1440 px window; widening the sidebar shrinks the info panel to its minimum first). Panels are **collapsible** (sidebar: `[`, info panel: `]`). When both are collapsed, the viewport is full width.
- Sidebar default width 300 px, resizable 240–480 px (drag or arrow keys on the divider; double-click resets). Long tree labels show their full name on hover; wordy group names have a short tree label (`names.short`), with the full name in the info panel. Info panel default 360 px, resizable 300–480 px. Widths persist in local storage.
- Floating toolbar (bottom center of viewport, pill-shaped): reset, predefined views menu, focus, isolate, X-ray, cross-section, explode, labels. Icon buttons with tooltips that show the keyboard shortcut.
- View cube / orientation gizmo (bottom-left or top-right of the viewport) showing anatomical directions (A/P/L/R/S/I). Clicking a face animates to that view.
- Loading and error states appear inside the viewport as unobtrusive overlays, never as blocking modal dialogs.

### 3.2 Responsive behavior

| Breakpoint | Layout |
|---|---|
| ≥ 1280 px (desktop) | Three columns as above. |
| 768–1279 px (tablet) | Sidebar and info panel become overlays that slide over the viewport. Only one is open at a time. Toolbar stays. |
| < 768 px (phone) | Viewport is full screen. Search in the top bar. Systems/tree in a full-height drawer. Info panel as a draggable bottom sheet (peek / half / full). Toolbar condensed into a "more" menu. Reduced-quality render profile by default (§8.4). |

### 3.3 Input mapping

| Action | Mouse | Trackpad | Touch | Keyboard |
|---|---|---|---|---|
| Orbit | Left-drag | One-finger click-drag | One-finger drag | Arrow keys (when viewport focused) |
| Pan | Right-drag / Shift+left-drag | Two-finger drag (with modifier, see note) | Two-finger drag | Shift+arrows |
| Zoom | Wheel | Pinch | Pinch | `+` / `-` |
| Select | Click | Click | Tap | Enter on focused tree item |
| Focus | Double-click | Double-click | Double-tap | `F` |
| Clear selection | Click empty space | | Tap empty space | `Esc` |

Note on trackpads: decide in Phase 1, with a quick user test, whether two-finger drag pans or orbits on Mac trackpads. Make it a setting either way.

Camera control requirements:

- Damping (inertia) on orbit, pan and zoom, tuned so motion feels physical but stops quickly (damping factor about 0.08–0.12 per frame at 60 fps, frame-rate independent).
- Orbit target defaults to the model center. After focusing a structure, the target is that structure's center.
- Rotation must never flip the model upside down unexpectedly. Recommended: orbit with the polar angle clamped just short of the poles, plus a separate "free rotate" option. Use `camera-controls` (yomotsu) for its smooth transitions, `fitToSphere`, and cancellable animations, unless a Phase 1 spike shows a problem.

### 3.4 Visual design

- **Look:** dark neutral UI (near-black charcoal background around the viewport, for example `#0E1014`, with subtle gradient or vignette), which makes anatomy stand out. A light theme is P2.
- **Viewport background:** soft radial gradient, not pure black. No skybox or environment visible.
- **Typography:** one modern sans-serif (for example Inter, or a similar open-license font), with tabular numbers for sliders. Latin names in italic.
- **Color:** one accent color for selection and focus (for example a cyan-teal), one for hover (lighter or white outline). System colors are used only for small swatches in the layer list, not to recolor the anatomy (except in an optional "color by system" mode, P2).
- **Anatomy colors:** realistic but stylized and consistent, like high-end medical illustration: bone ivory, muscle deep red with visible fiber direction, arteries red, veins blue, nerves yellow, lymphatics green, organs in their natural tones. Defined centrally as material presets (§6.4), not per mesh.
- **Motion:** UI panels animate 150–200 ms. Camera 600–900 ms. Nothing bounces.
- **Density:** no more than about 7 primary controls visible at once in the default state. Advanced settings are in menus and panels.
- **Iconography:** one consistent open-license icon set (for example Lucide).

Build a small set of design tokens (colors, spacing, radii, shadows, typography, motion durations) in one place, and use them everywhere.

### 3.5 Feedback and states

- Every action gives visible feedback within 100 ms (a highlight, a pressed state, a spinner).
- Hover highlight appears within one frame of the raycast result.
- Loading a system shows progress (bytes downloaded / total) in the layer row and a slim progress bar at the top of the viewport.
- Errors (asset failed to load, WebGL context lost, unsupported browser) show a clear message with a retry action. WebGL context loss must be recovered automatically where possible.
- Empty states: "No results for '…'. Try the Latin name or a synonym."

### 3.6 Onboarding

- First visit: a short, dismissible overlay with 3 tips (rotate, click to select, search). It doesn't come back once dismissed (local storage).
- A `?` button opens a keyboard and gesture reference.
- No tours that block the viewport.

### 3.7 Accessibility

Target **WCAG 2.2 AA** for all 2D UI.

- All controls are reachable and usable with the keyboard, with visible focus rings.
- The tree, search and info panel are the accessible way to explore anatomy without the canvas. Selecting in the tree must do everything clicking in 3D does.
- The canvas has an accessible name and an `aria-live` region that announces the selected structure.
- Contrast ≥ 4.5:1 for text. Don't use color as the only signal (selection also has an outline and a panel state).
- Respect `prefers-reduced-motion` and `prefers-contrast`.

### 3.8 Internationalization

All UI strings go through an i18n layer from day one (for example `i18next` or a small typed message catalog). Anatomical names are data, with per-language fields (§7.3). English only at launch.

**DECIDED D-02 (2026-12-19):** English only for the first release. The i18n layer stays, so languages can be added later. Latin names keep their current place (info panel, search).

---

## 4. Technical architecture and technology stack

### 4.1 Recommended stack

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Owner preference; type safety for a large data model. |
| UI framework | **React 19** | Owner preference; R3F requires React. |
| 3D | **three.js** via **React Three Fiber (R3F)** + **@react-three/drei** | Owner preference. Mature, huge ecosystem, good glTF support. R3F lets scene state follow app state cleanly. |
| Renderer | three.js **WebGLRenderer** (WebGL 2) at launch | Widest support, and every library we depend on (postprocessing, three-mesh-bvh, drei) is proven on it. Keep rendering code behind our own module so a later move to `WebGPURenderer` is possible. See note below. |
| Build | **Vite** | Fast, simple, good static output. No SSR needed for a canvas-first app. |
| State | **Zustand** (+ `immer` middleware where useful) | Small, fast, works well with R3F (can read state in the render loop without re-rendering React). |
| Camera controls | **camera-controls** (yomotsu), through drei's `CameraControls` | Smooth, interruptible transitions, `fitToSphere`, good touch support. |
| Raycasting | **three-mesh-bvh** | Fast picking on high-polygon meshes. |
| Post-processing | **postprocessing** (pmndrs) via `@react-three/postprocessing` | Outline, MSAA/FXAA, tone mapping. Ambient occlusion was removed (ADR 0025). |
| Text labels | **troika-three-text** (drei `Text`) for in-scene labels, or HTML overlays for the 2D label layer | SDF text stays sharp at any zoom. |
| UI components | **Radix UI primitives** (unstyled, accessible) + **Tailwind CSS** with design tokens | Accessible behavior for free; consistent styling. |
| Tree virtualization | **@tanstack/react-virtual** | Handles thousands of nodes. |
| Search | **MiniSearch** (or FlexSearch), run in a **Web Worker** | Fuzzy, prefix, small, client-side. |
| Data validation | **Zod** schemas for all content files, used at build time and in dev at runtime | Catches broken anatomy data before it ships. |
| Routing / URL state | Small custom URL-state module (or TanStack Router if real pages are needed later) | Only one main view; deep links encode state (§4.6). |
| Asset pipeline | **Blender 4.x** (Python `bpy` scripts, run headless) → **glTF-Transform** CLI/scripts (Node) | Repeatable, scriptable, reviewable. |
| Mesh compression | **Meshopt** (`EXT_meshopt_compression`) as the default; Draco only if a test shows clear benefit | Meshopt decodes very fast and keeps attributes we need; works with quantization. |
| Textures | **KTX2 / Basis Universal** (`KHR_texture_basisu`): UASTC for normal maps, ETC1S for color and roughness/AO | GPU-compressed textures reduce GPU memory by 4–8×. |
| Unit tests | **Vitest** + **React Testing Library** | |
| E2E and visual tests | **Playwright** (Chromium, Firefox, WebKit) | Includes screenshot comparison of the 3D view. |
| Lint and format | ESLint (typescript-eslint, react-hooks, jsx-a11y) + Prettier | |
| Package manager | **pnpm** workspaces | Monorepo with app, packages and pipeline. |
| Hosting | **Cloudflare Pages, free plan** (app and GLB assets served from the same site). See §4.8. | Free, no bandwidth charges for static files, global CDN, custom domain. No server needed. |

**Note on WebGPU:** three.js's `WebGPURenderer` is advancing quickly (recent releases add BatchedMesh fixes, XR support and more), and it has a WebGL 2 fallback. But the pmndrs post-processing stack and some drei helpers are built around WebGL. Start on WebGL 2. In Phase 5, run a spike to measure WebGPU and decide. Don't use renderer-specific APIs outside `src/engine/`.

**Check current versions before installing.** The versions named here reflect late 2026. Use the latest stable release of each, pin exact versions in `package.json`, and note any major-version issue you find.

### 4.2 Backend and database

**Decision: no backend.** This follows from the zero-budget rule (§1.5), not only from simplicity. All anatomy data is versioned content in the repository, compiled to static JSON at build time, and all assets are static files on a CDN. This is cheaper, faster, easier to cache and easier to test.

The table below lists features that would need a backend. **None of them are planned.** They would require the owner to change the budget rule first.

| Future need | Trigger | Likely choice |
|---|---|---|
| User accounts, saved views in the cloud | Not planned (D-01: free, no accounts). Save views locally in `localStorage` and via shareable URLs instead. | — |
| Content editing by anatomists | Content volume outgrows editing files in Git | Keep it in Git: contributors edit YAML/Markdown through GitHub pull requests (free). |
| Analytics | Owner wants usage data | None for launch (D-03, decided 2026-12-26); only free, cookieless Cloudflare Web Analytics if ever |

Keep the content schema (§7) independent of storage so it can move to a database later without changing the app's data layer interfaces.

### 4.3 High-level architecture

```
┌──────────────────────────────── Browser ────────────────────────────────┐
│                                                                        │
│  UI layer (React, Radix, Tailwind)                                     │
│   Sidebar · Tree · Search · InfoPanel · Toolbar · Overlays             │
│        │ reads / dispatches                                            │
│        ▼                                                               │
│  App state (Zustand stores)                                            │
│   selection · visibility · camera · tools · species · ui · loading     │
│        │                          ▲                                    │
│        ▼                          │ events (pick, hover, loaded)       │
│  Engine layer (R3F + three.js) — src/engine                            │
│   SceneRoot · AssetManager · StructureRegistry · Picking ·             │
│   Highlight · Visibility/Opacity · Clipping · Explode · Labels ·       │
│   CameraDirector · RenderQuality                                       │
│        │                                                               │
│        ▼                                                               │
│  Data layer — src/data                                                 │
│   SpeciesRepository · CatalogIndex · SearchClient (Web Worker)         │
│                                                                        │
└───────────────┬──────────────────────────────────┬─────────────────────┘
                │ fetch (CDN, immutable, hashed)    │
        ┌───────▼────────┐                 ┌───────▼──────────┐
        │ Content JSON    │                 │ GLB chunks + KTX2│
        │ (per species)   │                 │ (per species)    │
        └───────▲────────┘                 └───────▲──────────┘
                │ build step: validate + compile    │ asset pipeline
        ┌───────┴────────┐                 ┌───────┴──────────┐
        │ content/ (YAML │                 │ Blender sources + │
        │ or JSON source)│                 │ pipeline scripts  │
        └────────────────┘                 └──────────────────┘
```

Key rules:

- **UI components never touch three.js objects.** They read and write the Zustand stores. The engine subscribes to the stores and updates the scene.
- **The engine never hard-codes anatomy.** It works with structure IDs, the registry, and material presets from data.
- **Structure IDs are the only link between data and meshes** (§6.2, §7.4).
- **Avoid React re-renders in the render loop.** The engine reads store state with `getState()` / transient subscriptions inside `useFrame`, and mutates three.js objects directly.

### 4.4 State model (Zustand stores)

Each store lives in `src/state/` and has its own typed actions. Suggested shape:

- `speciesStore`: `activeSpeciesId`, loaded manifest.
- `selectionStore`: `selectedIds: StructureId[]`, `hoveredId`, `history`, `historyIndex`.
- `visibilityStore`: per-system `{visible, opacity}`, per-node overrides `Map<NodeId, {visible?, opacity?}>`, `isolation: {active, ids, ghost, snapshot}`. A pure function `resolveVisibility(structureId)` computes the final state from systems, overrides and isolation; it is unit-tested heavily.
- `cameraStore`: requested camera commands (`goToView`, `focus`, `reset`), current pose (for URL sync, throttled).
- `toolsStore`: x-ray, cross-section planes, explode amount and scope, labels mode.
- `loadingStore`: per-chunk status and progress, errors.
- `uiStore`: panel open/closed and widths, onboarding dismissed, settings (quality profile, trackpad mode).

### 4.5 Engine responsibilities

| Module | Responsibility |
|---|---|
| `AssetManager` | Loads GLB chunks (GLTFLoader with Meshopt and KTX2 loaders configured once), caches them, reports progress, handles retries and disposal. |
| `StructureRegistry` | Maps `StructureId` ↔ three.js objects after each chunk loads. Holds bounding boxes/spheres, explode vectors, base materials. Single source of truth for "which mesh is which structure". |
| `Picking` | BVH raycasting against visible, pickable meshes only. Pointer down/up click detection with a drag threshold. Hover throttled to once per frame. |
| `Highlight` | Outline (postprocessing `OutlineEffect` or selective outline) + tint by swapping to an instanced highlight material variant or a uniform, never by cloning materials per frame. |
| `VisibilityController` | Applies resolved visibility and opacity to objects. Switches materials between opaque and transparent variants. Updates raycast eligibility. |
| `ClippingController` | Section planes, cap rendering (§6.7). |
| `ExplodeController` | Applies offsets from precomputed vectors with animated interpolation. |
| `LabelLayer` | Projects anchor points, lays out labels with collision avoidance, occlusion checks. |
| `CameraDirector` | Receives camera commands, computes target poses from anatomical frames and bounds, runs animations via camera-controls. |
| `RenderQuality` | Picks a quality profile (§8.4), adapts DPR and effects when frame time is too high (drei `PerformanceMonitor` or similar). Renders on demand when nothing changes (`frameloop="demand"`) to save battery. |

### 4.6 URL state

Encode the shareable view in the URL query string, for example:

```
/?sp=homo-sapiens&sel=fma24166&sys=skel,musc:0.4&cam=<compact pose>&iso=1
```

- Updated with `history.replaceState`, debounced (300 ms), and never on every camera frame.
- Parsing is tolerant. Unknown IDs are ignored with a non-blocking notice.
- Versioned (`v=1`) so the format can change later.

### 4.7 Browser support

Latest two versions of Chrome, Edge, Firefox and Safari (macOS and iPadOS/iOS). Requires WebGL 2. Unsupported browsers get a friendly message page, not a broken canvas.

### 4.8 Free hosting, storage and deployment

Everything below is free. Limits were checked on 2026-12-18; re-check them when setting up, because free plans change.

| Need | Service (free) | Relevant limits | Design consequence |
|---|---|---|---|
| Web hosting + CDN | **Cloudflare Pages** | 20,000 files per site, **25 MiB max per file**, 500 builds/month; no bandwidth charge for static files; custom domains | GLB chunks must stay **≤ 8 MB** (already our rule, §6.10); keep the number of hashed files well under 20,000 (bundle descriptions per system, not one file per structure) |
| Source code, content, issues | **GitHub public repository** | Unlimited for public repos | Public repo is recommended: share-alike assets must be published anyway (§6.8), and Actions minutes are free for public repos (private: 2,000 min/month) |
| CI | **GitHub Actions** | Free for public repos | Keep e2e and visual tests efficient anyway |
| Blender source files | **Git LFS on GitHub** | Free: **10 GiB storage, 10 GiB bandwidth per month**. Over quota without a payment method, LFS stops working until next month; it does not bill. | Store only Blender sources in LFS. **Never download LFS files in CI.** Track usage. If sources approach the limit, move them to a separate public repo or to GitHub Release attachments |
| Built GLB chunks | **GitHub Releases** of an `assets-vX.Y.Z` tag | Release files up to 2 GiB each, no bandwidth quota | The asset pipeline runs on the developer's machine (Blender can't run cheaply in CI), uploads built chunks + manifest to a release; CI downloads the release assets and deploys them with the app |
| Deployment | GitHub Actions → `wrangler pages deploy` (Cloudflare's free CLI) | Needs a Cloudflare API token stored as a GitHub secret | Deploys `apps/web/dist` plus assets as one site; preview deploys for PRs |
| Domain | Registrar of the owner's choice | **The only paid item** | Point DNS at Cloudflare (free DNS plan) |

Rules that follow from this:

- Built GLB files are **not committed to Git** and **not stored in LFS**. They come from a versioned GitHub Release, pinned in `assets-pipeline/assets-version.json`.
- Long-lived cache headers (`Cache-Control: public, max-age=31536000, immutable`) for all hashed files through a Cloudflare Pages `_headers` file; short cache for `index.html`.
- If a free limit is ever hit, the fix must stay free (smaller chunks, fewer files, another free host). Report it to the owner; never add billing.

---

## 5. Project structure and code organization

Use a pnpm monorepo. Create this layout in Phase 0; folders may start empty.

```
/
├── CLAUDE.md                     ← this file
├── README.md                     ← how to run, build, and contribute
├── package.json / pnpm-workspace.yaml
├── apps/
│   └── web/                      ← the atlas web app (Vite + React + R3F)
│       ├── index.html
│       ├── public/
│       └── src/
│           ├── main.tsx
│           ├── app/              ← App shell, layout, providers, routing/URL state
│           ├── ui/               ← presentational components (design system)
│           │   ├── tokens/       ← colors, spacing, typography, motion
│           │   └── components/   ← Button, IconButton, Slider, Panel, Tooltip, …
│           ├── features/         ← feature modules (UI + hooks for one feature)
│           │   ├── layers/       ← system list, opacity controls, presets
│           │   ├── tree/         ← hierarchy tree
│           │   ├── search/       ← search box, results, worker client
│           │   ├── info-panel/
│           │   ├── toolbar/
│           │   ├── cross-section/
│           │   ├── explode/
│           │   ├── labels/
│           │   └── onboarding/
│           ├── engine/           ← all three.js / R3F code (see §4.5)
│           │   ├── scene/        ← SceneRoot, lights, environment, background
│           │   ├── assets/       ← AssetManager, loaders setup
│           │   ├── registry/     ← StructureRegistry
│           │   ├── picking/
│           │   ├── materials/    ← material presets, highlight/ghost variants
│           │   ├── camera/       ← CameraDirector, anatomical frames
│           │   ├── clipping/
│           │   ├── explode/
│           │   ├── labels/
│           │   ├── postfx/
│           │   └── quality/
│           ├── state/            ← Zustand stores + selectors (pure, tested)
│           ├── data/             ← SpeciesRepository, CatalogIndex, search worker
│           ├── i18n/
│           ├── lib/              ← small generic utilities (no React, no three)
│           └── test/             ← test helpers, fixtures
├── packages/
│   ├── anatomy-schema/           ← Zod schemas + TS types for all content (§7). Shared by app, content build and pipeline.
│   └── content-build/            ← validates content/, compiles per-species JSON bundles + search index
├── content/                      ← source of truth for anatomy DATA (not meshes)
│   └── species/
│       ├── homo-sapiens/
│       │   ├── species.yaml      ← manifest: systems, views, frames, presets, asset chunks
│       │   ├── structures/       ← one file per system or region, YAML or JSON
│       │   ├── relations/
│       │   ├── descriptions/     ← Markdown per structure, with front matter for sources
│       │   └── sources.yaml      ← bibliography and asset attributions
│       └── _fixture-species/     ← tiny fake species used by tests to prove multi-species works
├── assets-pipeline/
│   ├── README.md                 ← how to run the pipeline, requirements
│   ├── blender/                  ← bpy scripts: validate, normalize, name, split, export
│   ├── gltf/                     ← glTF-Transform scripts: optimize, compress, report
│   ├── registry/                 ← asset license registry (§6.8)
│   └── reports/                  ← generated budget reports (git-ignored except summaries)
├── assets-source/                ← Blender sources, stored in Git LFS within the free quota (§4.8)
├── docs/
│   ├── adr/                      ← Architecture Decision Records (0001-…md)
│   ├── content-guide.md          ← how to add/edit structures, naming rules, sourcing rules
│   └── asset-guide.md            ← modeling and export rules for artists
└── e2e/                          ← Playwright tests + visual baselines
```

Dependency rules (enforce with ESLint `import/no-restricted-paths` or `eslint-plugin-boundaries`):

- `ui/` imports nothing from `engine/`, `state/` or `features/`.
- `features/` may import `ui/`, `state/`, `data/`, `lib/`. It must not import `three` directly.
- `engine/` may import `state/`, `data/`, `lib/`, `three`, R3F. It must not import `features/` or `ui/`.
- `state/` imports only `lib/` and `anatomy-schema` types.
- Nothing imports from `content/` directly; the app consumes the **compiled** bundles.

---

## 6. 3D rendering and anatomical asset requirements

### 6.1 Asset quality bar

- **Accuracy:** geometry derived from real anatomical data (segmented imaging data or modeled by medical artists from cited references), checked by a qualified anatomist before release where one is available (**DECIDED D-05:** the owner reviews for now; everything stays `draft` until then).
- **Completeness:** every structure in the catalog for a released system has a mesh, or is explicitly marked `meshStatus: "none"` in data.
- **Topology:** clean, manifold where possible, no flipped normals, no zero-area faces, no stray vertices, no self-intersections visible from typical views. Shared boundaries between adjacent structures should not show gaps or z-fighting at normal zoom.
- **Detail:** enough density that silhouettes stay smooth at close zoom on the focused structure; fine surface detail (bone texture, muscle fiber direction) from normal maps rather than extra triangles.
- **Consistency:** one coordinate system, one unit (meters), one scale, one rest pose (standard anatomical position) across all systems.

### 6.2 Mesh identification (critical)

Every selectable structure must be a separately identifiable node in the glTF.

- **Node name = Structure ID.** Each mesh node is named exactly with its stable `StructureId` (§7.4), for example `fma24166` or `hs.bone.frontal`. Never rely on artist-friendly names or on node order.
- Also write the ID into glTF `extras`: `{ "structureId": "...", "schema": 1 }`. The loader reads `extras` first and falls back to the name.
- One structure may consist of several mesh primitives (for different materials); they all share the same node and ID.
- A structure must not be merged with another structure during optimization. glTF-Transform steps that join or flatten nodes (`join`, `flatten`, `instance`) must be configured to keep structure boundaries (for example run `join` only within a node, or not at all).
- The pipeline produces a **mesh manifest** per chunk: `structureId → {chunk, node, triangleCount, bounds, explodeVector}`. The content build checks that every catalog structure with `meshStatus: "present"` has exactly one entry and vice versa. A mismatch fails the build.
- **Laterality:** left and right are separate structures with separate IDs and meshes, even if one is a mirror of the other (mirroring is allowed in the pipeline to save authoring effort, but the exported nodes are separate).

### 6.3 Coordinate system and anatomical frames

- glTF convention: right-handed, **+Y up**, meters. For the human model in standard anatomical position: **+Y = superior**, **+Z = anterior**, **+X = the subject's left**. Document this in `species.yaml` as the species' anatomical frame, so each species can declare its own (quadrupeds and birds have different conventions for "superior/anterior" vs "dorsal/cranial").
- The model is centered so the origin is at floor level between the feet (or at the body's bounding-box center; choose one in Phase 1 and record an ADR).
- Predefined views are defined per species in `species.yaml` as directions in that species' frame, with labels (e.g. for humans "Anterior"; for a dog later "Lateral (left)", "Dorsal", "Ventral", "Cranial", "Caudal").

### 6.4 Materials and look

- Use `MeshStandardMaterial` / `MeshPhysicalMaterial` (PBR) with a small set of **material presets** defined in data (`bone`, `cartilage`, `muscle`, `tendon`, `ligament`, `artery`, `vein`, `nerve`, `lymph`, `organ-*`, `skin`, `fat`, `gland`, …). Each structure refers to a preset; the engine shares one material instance per preset per render state (opaque, transparent, highlighted, ghost). Avoid one material per mesh.
- Lighting: image-based lighting from a neutral studio HDRI (open license, e.g. from Poly Haven, CC0) converted to a prefiltered environment map, plus one soft key light. No shadows on by default (expensive and rarely helpful for anatomy); evaluate contact shadows / AO.
- Post-processing (desktop "High" profile): MSAA, tone mapping, outline for selection. Low profile: FXAA and outline only. **No ambient occlusion** (ADR 0025, 2026-12-24): it cost about 8 ms per frame for a barely visible gain.
- Optional subsurface-like look for organs and muscle can be approximated with `sheen`/`transmission` sparingly; only if it holds 60 fps.

### 6.5 Exploded view data

- Compute an **explode vector** per structure in the pipeline: by default the direction from its parent group's center to the structure's center, scaled by distance; override per structure in content when the default looks wrong (e.g. skull bones, vertebrae stack along Y).
- Store explode vectors in the mesh manifest, not in the GLB transforms. The engine applies `position = rest + vector × amount`.
- Exploding must also move labels and bounding data used for picking and focus.

### 6.6 Transparency

- Opaque and transparent structures render in separate passes. Transparent materials use `depthWrite: false`, back-face culling where possible, and per-object sorting.
- To reduce sorting artifacts on nested transparent layers (skin over muscle over organs), evaluate in Phase 3: (a) render order by depth layer from data (outer layers drawn last), (b) a two-pass "depth pre-pass then blend" for each transparent layer, (c) weighted blended order-independent transparency. Pick by visual quality at 60 fps; record an ADR.
- "Ghost" context (isolation with faint surroundings) uses a separate low-opacity, unlit or fresnel-edge material so it never competes with the focus.

### 6.7 Cross-sections

- Use three.js clipping planes (`material.clippingPlanes`, with `renderer.localClippingEnabled`).
- **Cut surfaces must look solid**, not hollow. Implement stencil-based capping: for each clipped closed mesh, render back faces and front faces into the stencil buffer, then draw a cap plane colored with the structure's preset cap color. This requires meshes to be closed (watertight); the pipeline must flag non-watertight structures, and those fall back to rendering back faces in a flat cap color.
- Plane gizmo: drag along the plane normal, rotate with a handle, numeric slider. Presets for sagittal/coronal/transverse.
- Option to clip all systems or only selected systems (e.g. cut through muscles but keep the skeleton whole).

### 6.8 Asset license registry (mandatory)

`assets-pipeline/registry/assets.yaml` records every third-party asset (there are no paid or commissioned assets, §1.5):

```yaml
- id: z-anatomy-skeleton-2024
  source: https://...
  author: ...
  license: CC-BY-SA-4.0
  licenseUrl: https://creativecommons.org/licenses/by-sa/4.0/
  attribution: "Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D © DBCLS (CC BY 4.0)"
  shareAlike: true
  nonCommercial: false
  modifications: "Retopologized, renamed to FMA IDs, split left/right"
  usedIn: [skeletal]
  approvedBy: <owner>       # who approved use
  approvedOn: 2026-..-..
```

- The pipeline refuses to export a chunk that contains geometry whose source isn't in the registry.
- **Non-commercial (NC) assets:** allowed, because the product is free with no ads (D-01). They must be flagged `nonCommercial: true`, kept in their own chunks, and listed on the Attributions page. The pipeline has a `--commercial-safe` flag that refuses NC assets, so they can be found and replaced quickly if the product is ever monetized. **Prefer a non-NC source when quality is similar.**
- The app generates an **Attributions** page and per-structure source lines (FR-INFO-05) from this registry.
- **Share-alike (decided, D-06):** CC BY-SA assets are accepted. Meshes derived from them are released under **CC BY-SA 4.0**, and they are published (as a release download) together with the scripts that rebuild them from the pinned public sources, so others can reuse them under the same terms. (The Blender source files themselves are not stored in the repository; see D-16.) The license applies to the 3D assets, not to the app code (the app only displays them). Record this in ADR `000X-asset-licensing.md`, and add a `LICENSE-ASSETS.md` file at the repo root that states which assets are BY-SA, BY, or BY-NC(-SA) and why.

### 6.9 Temporary development assets

- Phase 1 may use a small, openly licensed sample (e.g. a few bones from BodyParts3D, CC BY 4.0) to build the pipeline and engine.
- Temporary assets live under `assets-source/_dev/`, are tagged `devOnly: true` in the registry, and the production build fails if any `devOnly` asset is included.

### 6.10 Chunking strategy

- One or more GLB **chunks per system**, split further by region for large systems (muscular, cardiovascular, nervous) so no chunk is larger than about **8 MB** compressed.
- Each chunk is independently loadable and has a hashed filename (`skeletal.axial.3f9a1c.glb`) for immutable CDN caching.
- Optional **LOD**: a low-detail "overview" version of each chunk (about 25 % of triangles) loads first; the full-detail version streams in when the system is focused or the camera is close. Implement LOD only if Phase 2 measurements show the budget can't be met otherwise.

---

## 7. Anatomical data architecture

### 7.1 Design goals

- Species-agnostic schema: nothing in the schema assumes human anatomy.
- Stable IDs that survive renaming and re-modeling.
- Hierarchy is a **directed acyclic graph**, not strictly a tree, because one structure can belong to several groupings (system view and region view, or multiple systems). Each grouping ("view") is a tree over the same nodes.
- Relations are typed and directional.
- All human-readable text is localizable and sourced.
- Validated by Zod schemas at build time; the app consumes compiled, validated bundles.

### 7.2 Species manifest (`species.yaml`)

```yaml
id: homo-sapiens
schemaVersion: 1
displayName: { en: "Human" }
scientificName: "Homo sapiens"
variants:                      # sex-specific models; D-07: male only for now, female later
  - id: male-adult
    default: true
anatomicalFrame:
  up: [0, 1, 0]                # superior
  forward: [0, 0, 1]           # anterior
  left: [1, 0, 0]              # subject's left
  units: meters
terminology: TA2               # naming standard used for this species
systems:                       # ordered as shown in the UI
  - id: skeletal
    name: { en: "Skeletal system" }
    colorSwatch: "#E8DFC8"
    rootNode: hs.sys.skeletal
  # … muscular, nervous, cardiovascular, respiratory, digestive,
  #   urinary, reproductive, lymphatic, integumentary, endocrine
groupings:                     # alternative navigation trees
  - id: by-system
    default: true
  - id: by-region
views:
  - id: anterior
    label: { en: "Anterior" }
    direction: [0, 0, 1]       # camera looks from +Z toward origin
    up: [0, 1, 0]
    shortcut: "1"
  # posterior, left-lateral, right-lateral, superior, inferior
depthLayers: [integument, superficial-muscle, deep-muscle, viscera, skeleton]
presets: [...]                 # FR-SYS-08
assetChunks:
  - id: skeletal.axial
    url: assets/homo-sapiens/skeletal.axial.[hash].glb
    systems: [skeletal]
    bytes: 0                   # filled by build
```

### 7.3 Structure record

```ts
type StructureId = string;       // stable, opaque, never reused

interface Structure {
  id: StructureId;
  kind: "structure" | "group";   // groups have no mesh of their own
  names: {
    preferred: LocalizedText;    // "Frontal bone"
    latin?: string;              // "Os frontale" (TA2)
    synonyms?: LocalizedText[];  // common and older names
  };
  externalIds?: {                // cross-references to ontologies; optional
    fma?: string;                // "FMA:52734"
    ta2?: string;                // TA2 ID
    uberon?: string;             // for cross-species mapping later
  };
  systems: SystemId[];           // one or more
  regions?: RegionId[];
  laterality?: "left" | "right" | "midline" | "bilateral";
  pairedWith?: StructureId;      // left ↔ right
  depthLayer?: string;           // from species.depthLayers
  material?: MaterialPresetId;   // required when meshStatus is "present"
  meshStatus: "present" | "planned" | "none";
  parents: { grouping: GroupingId; parent: StructureId; order?: number }[];
  explodeOverride?: [number, number, number];
  contentRef?: string;           // path to description Markdown
  sources: SourceId[];           // at least one for names; required
  reviewStatus: "draft" | "reviewed" | "approved";
}
```

### 7.4 Structure ID rules

- IDs are **stable forever** once released. Renaming a structure changes its names, never its ID. Removed IDs are kept in a `retired.yaml` list so old URLs can show "this structure no longer exists" or redirect.
- **DECIDED D-08 (2026-12-17):** our own readable, namespaced IDs (`hs.bone.frontal`, `hs.bone.femur.l`), with FMA and TA2 codes (and Uberon where useful) stored in `externalIds`. The species prefix (`hs.` for *Homo sapiens*, later e.g. `cf.` for *Canis familiaris*) avoids collisions. The asset import scripts keep the mapping table from source IDs (FMA) to ours. FMA-style IDs such as `fma52734` are **not** used as structure IDs.
- IDs: lowercase ASCII, digits, `.`, `-`; laterality suffix `.l` / `.r`.

### 7.5 Relations

```ts
interface Relation {
  from: StructureId;
  type: RelationType;            // articulates_with | origin | insertion | innervated_by |
                                 // supplied_by | drained_by | continuous_with |
                                 // contains | adjacent_to | ...
  to: StructureId;
  sources: SourceId[];
  note?: LocalizedText;
}
```

- Relation types are defined per species in the manifest, from a shared base vocabulary, so a species can add types (e.g. avian air sacs) without changing code.
- Symmetric types (`articulates_with`, `adjacent_to`) are stored once and expanded at build time.

### 7.6 Compiled output

`packages/content-build` produces, per species:

- `catalog.[hash].json`: structures, groupings (pre-built child lists), systems, relations, views, presets. Target ≤ 1.5 MB gzipped for the full human catalog; split by system if it grows beyond that.
- `search-index.[hash].json`: serialized MiniSearch index (names, Latin, synonyms, per language).
- `descriptions/<id>.[hash].json` or one file per system: loaded on demand when a structure is selected.
- `mesh-manifest.[hash].json`: merged pipeline manifests (§6.2).
- `attributions.[hash].json`: from the asset registry and sources.

The build fails on: schema violations, unknown IDs in relations or parents, cycles within a grouping, duplicate IDs, missing sources, structures marked `present` with no mesh, meshes with no structure, `devOnly` assets in production.

### 7.7 Content sourcing rules

- **Names and hierarchy:** Terminologia Anatomica 2 (TA2, FIPAT) as the naming authority for humans, cross-checked with the FMA ontology. Record which source each name came from. (**Verify the licenses of TA2 and FMA data files before bulk import**; see Appendix A.)
- **Descriptions:** written by the team, or adapted from openly licensed text. Never copy textbook or other copyrighted text. **Adapting Wikipedia text is allowed** (CC BY-SA, accepted under D-06): each adapted description links to the source article and revision, is marked CC BY-SA, and must be checked for accuracy before it is marked `reviewed`. Prefer rewriting short, accurate summaries over long copied passages.
- **Every factual claim** in descriptions should trace to a source in `sources.yaml`.
- **Review workflow:** `draft` → `reviewed` (checked by a second person) → `approved` (anatomist). Production builds can be configured to show only `approved` content, or show everything with a "draft" marker. **DECIDED D-09 (2026-12-19, revised 2026-12-26):** production shows unreviewed content with a plain notice that it has not been reviewed by an anatomy expert and is not medical advice (no "Draft" badge).

### 7.8 Multi-species considerations

- Each species has its own manifest, systems list, frames, views, groupings, depth layers and relation vocabulary. **No shared global list of systems.** (Birds, for instance, need air sacs under respiratory, and some groupings that don't exist in mammals.)
- Cross-species homology (e.g. human femur ↔ dog femur) is optional metadata via `externalIds.uberon`, used later for comparison features. It must never be required for a species to load.
- The fixture species in `content/species/_fixture-species/` must use a **different** system list, frame and view set from humans, so tests prove nothing is hard-coded.

---

## 8. Performance requirements and optimization strategy

### 8.1 Reference hardware

- **Desktop reference:** a 2020-era laptop with integrated graphics (Apple M1 MacBook Air, or Intel Iris Xe), 1440p-class display, Chrome latest.
- **Desktop high-end:** discrete GPU (e.g. RTX 3060 class).
- **Tablet reference:** iPad (10th gen or newer), Safari.
- **Phone reference:** iPhone 13 / mid-range Android 2023 (e.g. Pixel 7a).
- **Network reference:** 50 Mbps for desktop, 10 Mbps for mobile.

### 8.2 Budgets (must be checked in CI where possible)

| Metric | Desktop reference | Tablet | Phone |
|---|---|---|---|
| Frame rate during interaction | ≥ 60 fps (p95 frame ≤ 18 ms) | ≥ 45 fps | ≥ 30 fps |
| Time to first interactive 3D view (default scene: skeleton) | ≤ 3 s | ≤ 5 s | ≤ 6 s |
| JS bundle (initial, gzipped) | ≤ 400 KB app code (three.js and R3F in a separately cached vendor chunk, ≤ 300 KB) | same | same |
| Default scene download | ≤ 11 MB (raised from 10 MB by the owner on 2026-12-19, ADR 0018) | ≤ 10 MB | ≤ 6.5 MB (low profile; raised from 6 MB by the owner on 2026-12-18, ADR 0007) |
| Each system chunk set | ≤ 25 MB total, no single chunk > 8 MB | | lower LOD |
| Triangles visible (all systems on) | ≤ 6 M | ≤ 3 M | ≤ 1.5 M (LOD) |
| Draw calls (all systems on) | ≤ 800 (target ≤ 400) | ≤ 400 | ≤ 250 |
| GPU memory (all systems loaded) | ≤ 1.5 GB | ≤ 800 MB | ≤ 500 MB |
| Pick latency (click to highlight) | ≤ 1 frame + 16 ms | | |
| Search keystroke to results | ≤ 50 ms | ≤ 80 ms | ≤ 100 ms |

These numbers are starting targets. Measure them in Phase 2 with the real assets and adjust them with the owner if needed; record changes in an ADR.

### 8.3 Optimization techniques (apply in this order, measure after each)

1. **Asset pipeline:** weld, remove unused data, quantize attributes (`KHR_mesh_quantization`), simplify where invisible detail exists (meshoptimizer `simplify` with an error threshold), Meshopt compression, KTX2 textures, texture atlasing per material preset, power-of-two textures, max 2K for most textures, 4K only for large surfaces (skin, skull) on the High profile.
2. **Lazy loading:** only the default scene loads at start; other systems load on demand; prefetch the most likely next system when idle (`requestIdleCallback`).
3. **Shared materials** per preset and state (§6.4) to keep shader programs and state changes low. Precompile shaders (`renderer.compile`) after each chunk loads, before showing it, to avoid hitches.
4. **Draw call reduction:** where many small structures share a material (e.g. vertebrae, small vessels), evaluate `BatchedMesh` so they draw in one call while staying individually selectable and hideable (BatchedMesh supports per-instance visibility and color). Keep per-structure identity through the registry.
5. **Raycasting:** three-mesh-bvh on every mesh, built in a worker or lazily on first hover; skip invisible or low-opacity meshes; hover raycast at most once per frame and only when the pointer moved.
6. **Render on demand:** `frameloop="demand"`; invalidate on input, animation, or state change. Idle CPU/GPU usage near zero.
7. **Adaptive quality:** lower DPR (min 1.0 desktop, 0.75 phone), turn off AO, then switch to lower LOD when frame time exceeds budget for > 1 s. Restore when stable.
8. **Memory:** dispose geometries, materials and textures of unloaded chunks; cap the chunk cache on mobile (LRU) and unload hidden systems after a timeout.
9. **Main thread:** parsing big JSON and building search indexes in Web Workers; GLB decoding uses Meshopt's WASM decoder (fast) and KTX2 transcoder in workers.

### 8.4 Quality profiles

| Profile | Default on | DPR | AO | AA | Texture max | LOD |
|---|---|---|---|---|---|---|
| High | Desktop with discrete GPU | up to 2 | Off (removed, ADR 0025) | SMAA | 4K | Full |
| Standard | Desktop integrated, tablets | up to 1.5 | Off | SMAA/FXAA | 2K | Full |
| Low | Phones, or after adaptive downgrade | up to 1.25 | Off | FXAA | 1K | Low |

User can override in settings. Detection uses a GPU tier heuristic (e.g. `detect-gpu`) plus the adaptive monitor.

### 8.5 Measuring

- A dev-only performance overlay (`?perf=1`): FPS, frame time, draw calls, triangles, geometries, textures, GPU memory estimate (`renderer.info`), loaded chunks.
- A pipeline budget report per build (triangles, bytes and texture memory per chunk), compared against budgets; CI fails when a chunk exceeds budget by more than 10 %.
- Playwright performance smoke test that loads the default scene and checks load time and that no long tasks over 200 ms happen after the first render (on CI hardware, using relative thresholds).

---

## 9. Development phases and priorities

Each phase ends with a demo build and a short written summary for the owner. Do not start a phase until the previous phase's exit criteria are met or the owner agrees to move on.

### Phase 0 — Foundations (no anatomy yet)

- Monorepo, tooling, lint/format/type check, Vitest, Playwright, CI (GitHub Actions: lint, typecheck, unit, build, e2e on Chromium).
- `anatomy-schema` with Zod schemas and types; `content-build` skeleton; fixture species with a few primitive meshes (cubes/spheres named with fixture IDs) and a tiny pipeline that exports them.
- App shell: layout, panels (collapsible, resizable), design tokens, empty viewport with camera controls, URL state skeleton.
- ADRs: 0001 stack, 0002 coordinate frame and origin, 0003 state management approach.

**Exit:** fixture species loads, renders, is clickable, shows its tree, and all CI checks pass.

### Phase 1 — Asset pipeline and asset source decision

- Run the asset source evaluation (Appendix A) with real samples: import candidate models into Blender, check accuracy, topology, coverage, naming and license. Produce a written comparison confirming or adjusting the chosen source plan (D-10, decided: see Appendix A.4) and report it to the owner.
- Build the Blender scripts: validate (normals, manifold, scale, orientation), rename to structure IDs, split left/right, assign material presets, compute bounds and explode vectors, export chunks.
- Build glTF-Transform optimization and the budget report.
- Build the license registry and the checks in §6.8.

**Exit:** a repeatable `pnpm assets:build` command turns Blender sources for one system into optimized chunks + manifest, with a budget report, and fails on license or naming problems.

### Phase 2 — Core viewer with the skeletal system (MVP part 1)

- Full skeletal system with catalog data (names, Latin, hierarchy: axial/appendicular → regions → bones, left/right).
- Viewport: orbit, zoom, pan, reset, predefined views, view cube, focus, animated transitions.
- Picking, hover, selection highlight, info panel (names, breadcrumb, hierarchy relations).
- Tree with visibility toggles; isolate/hide/show all.
- Search (worker) with focus-on-result.
- Material presets, lighting, post-processing; quality profiles; perf overlay.
- Measure budgets with real data.

**Exit:** a polished skeleton explorer that meets §8 budgets on desktop reference hardware. Owner reviews look and feel.

### Phase 3 — Multiple systems and transparency (MVP part 2)

- Add muscular system (with depth layers) and integumentary (skin) as the next two, because they show off layering. Then cardiovascular and nervous.
- System toggles, per-system and per-node opacity, X-ray mode, presets.
- Lazy loading per system with progress UI.
- Transparency sorting approach chosen and documented.
- Tablet and phone layouts.

**Exit (MVP):** skeleton, muscles, skin, cardiovascular and nervous systems explorable with all P0 features; responsive; accessible; budgets met.

### Phase 4 — Advanced exploration (first full release)

- Remaining systems: respiratory, digestive, urinary, reproductive, lymphatic, endocrine.
- Labels (FR-EXP-06). **Done 2026-12-24 (ADR 0034).**
- Cross-section with capping (FR-EXP-07). **One plane done 2026-12-24 (ADR 0035); quality and drag speed reworked 2026-12-25; outlines and start position 2026-12-26;** the second and third planes are **not for launch** (owner, 2026-12-26).
- Exploded view (FR-EXP-08). **Done 2026-12-25 (ADR 0038); by body region since 2026-12-26 (ADR 0040),** with body regions from the pipeline instead of per-structure explode vectors; one tool at a time with the cross-section; the amount is in shared links.
- Typed relations and related-structure navigation with history (§2.7). **Selection history (Alt+←/→), multi-select (Ctrl/⌘+click) and parent picking (Alt+click) done 2026-12-26 (ADR 0042);** **muscle relations (innervation, origin, insertion) from Z-Anatomy done 2026-12-26 (ADR 0043)**; other typed relations not for launch.
- Region grouping in the tree. **Done 2026-12-26 as our own tree: system → body region → structure (ADR 0043).**
- Descriptions content for priority structures. **56 done 2026-12-26, adapted from Wikipedia, for the owner's review (ADR 0043).**
- Attributions page. **Done 2026-12-24 (ADR 0033).**

**Exit:** all 11 systems, all P1 features, content reviewed per D-09.

### Phase 5 — Hardening and launch

- Performance pass (LOD if needed), WebGPU spike, cross-browser fixes, accessibility audit, no analytics (D-03, decided 2026-12-26), Cloudflare Pages + domain setup (§4.8), cache headers, a careful self-check of every license and attribution against the registry (no paid legal review; flag anything unclear to the owner).

### Pre-launch checklist (must be cleared before the first public release)

- [x] **Z-Anatomy share-alike reading.** **Done 2026-12-28: the source is published (new repository, GPL-3.0-only, a BY-SA 4.0 compatible licence) with the adapted models as a release download.** Z-Anatomy's own FAQ says integrating the model "inside an app made to read it requires sharing the modified model and the code of this app" (quotes in ADR 0043). **Owner, 2026-12-26 (review 11): the source code is to be published at launch** (a fresh one-commit copy is prepared, not published); the repository stays private. Still open: the code licence (D-14; GPL-3.0 recommended in ADR 0044, being a BY-SA 4.0 compatible licence).
- [x] **TA2 terms.** **Resolved by owner decision, not legal advice (owner review 11, 2026-12-26):** the owner counts the 8 label groups and the 38 wholes, the only TA2 groupings still in use, as individual terms. No TA2 codes and no TA2 order are in the content or the build; the published tree is our own. The git history of the private repository still holds TA2 codes; the source is to be published from a fresh one-commit copy (ADR 0044).
- [ ] Every asset in `assets-pipeline/registry/assets.yaml` is `approved`, none is `devOnly`, and `pnpm build:production` passes.
- [ ] **Real-device testing** (deferred by the owner on 2026-12-19): measure §8.2 on the reference hardware (§8.1) — the M1 MacBook Air (desktop), an iPad 10th gen or newer (tablet, Safari, ≥ 45 fps) and an iPhone 13 / Pixel 7a (phone, ≥ 30 fps, Low tier, 10 Mbps); check touch gestures (orbit, pinch, two-finger pan, tap, double-tap), the phone bottom sheet and drawer, Safari's dynamic toolbars (`100dvh`), and WebGL context loss on mobile. Until then all numbers come from the owner's M4 and Chrome device emulation. Include the **first-click pick latency** on the M1 Air (about 45 ms on the M4, accepted for Phase 3 by the owner on 2026-12-19; budget about 33 ms).
- [ ] **Manual accessibility and robustness checks** (moved here by the owner on 2026-12-19): a full keyboard-only pass and a screen-reader pass (VoiceOver on macOS and iOS) over the tree, search, info panel and viewport announcements (§3.7); `prefers-reduced-motion` (instant or very short camera transitions, FR-CAM-08); WebGL context loss and recovery (§3.5), including on mobile.

### Later (P2, not planned in detail)

Species switcher and the first animal species, light theme, orthographic camera, measurements, screenshot export, multi-select relation highlighting, local saved views (`localStorage`). No accounts (D-01).

---

## 10. Testing and quality requirements

### 10.1 Test layers

| Layer | Tool | What to test | Coverage target |
|---|---|---|---|
| Schema and content | Vitest + content-build | Every content rule in §7.6; that the real human catalog passes; that broken fixtures fail with clear messages | 100 % of validation rules have a failing-fixture test |
| Pure logic | Vitest | `resolveVisibility`, selection history, URL encode/decode, camera pose math (frames → views, fit to bounds), explode math, search ranking | ≥ 90 % lines in `state/`, `lib/`, `data/` |
| Components | Vitest + RTL | Tree (expand, toggle, keyboard), search (keyboard navigation), info panel states, layer controls | Key interactions covered |
| Engine | Vitest with a headless three.js scene (no WebGL renderer) | Registry mapping, visibility application, material variant switching, picking against BVH with known geometry | Core paths covered |
| End to end | Playwright | User flows: load → rotate → select → isolate → search → focus → toggle systems keeps camera → URL deep link restores state | All P0 flows |
| Visual regression | Playwright screenshots of the canvas with a fixed camera, fixed DPR, animations off, deterministic render | Default view per system, selection highlight, X-ray, cross-section, explode | Baselines reviewed by a human before accepting |
| Accessibility | `@axe-core/playwright` + manual keyboard pass per phase | No serious/critical axe violations | 0 violations |
| Performance | Budget report (pipeline), bundle size check (`size-limit`), Playwright perf smoke | §8.2 | CI fails on regressions beyond thresholds |
| Pipeline | Python unit tests for Blender script helpers (pure functions), plus a sample-file end-to-end run in CI if Blender can run headless there | Naming, splitting, validation | |

### 10.2 Anatomical accuracy QA

- Accuracy can't be fully automated. Each system goes through a **review checklist** (`docs/content-guide.md`): names match TA2, hierarchy correct, laterality correct, positions plausible, no missing major structures, relations correct.
- The reviewer and date are recorded per structure (`reviewStatus`).
- Bugs about anatomy get the label `anatomy-accuracy` and are treated as high priority.

### 10.3 Definition of done (any task)

- Code type-checks in strict mode, lint passes, tests added/updated and passing.
- No new console errors or warnings in the browser.
- Works with keyboard; doesn't break reduced motion.
- No performance budget regressions (check the perf overlay for 3D changes).
- Any new asset is in the license registry.
- Any new tool or package installed outside the repo is in `INSTALLED.md` with uninstall steps (§1.6).
- Total project disk use is still within the limit (§1.6) after large changes.
- Any architectural decision has an ADR.
- User-visible strings go through i18n.

### 10.4 Multi-species guard

A test loads the fixture species end to end (catalog, tree, picking, views) and asserts that the UI shows its systems and views, not the human ones. If someone hard-codes human anatomy anywhere, this test should fail.

---

## 11. Coding conventions and architectural guidelines

### 11.1 TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`.
- No `any`. Use `unknown` and narrow. Content types come from Zod (`z.infer`), not hand-written duplicates.
- Branded types for IDs: `type StructureId = string & { __brand: "StructureId" }`.
- Prefer pure functions and plain data. Classes only in the engine where they wrap three.js lifetimes (with an explicit `dispose()`).

### 11.2 React and R3F

- Function components and hooks only.
- Keep three.js object creation out of render bodies; use `useMemo` / refs, and dispose on unmount.
- In `useFrame`, never call `setState` or create objects; reuse temporary vectors and matrices from a module-level pool.
- Read store values in the render loop through `store.getState()` or transient subscriptions, not hooks that cause re-renders.
- Use `invalidate()` with `frameloop="demand"` whenever the scene changes.
- Suspense boundaries around asset loading, with explicit loading UI.

### 11.3 State

- All app state that more than one component uses goes in a Zustand store. Local UI state (a menu open) can stay in the component.
- Stores expose actions; components don't mutate state directly.
- Derived state is computed by memoized selectors, tested in isolation.

### 11.4 Naming and files

- Files: `PascalCase.tsx` for components, `camelCase.ts` for other modules, `kebab-case` for folders.
- One component per file. Co-locate tests (`Foo.test.tsx`) and stories if added.
- Anatomy terms in code use the schema's words (structure, system, grouping, relation), never human-specific words like "organ" or "bone" in generic code paths.

### 11.5 Styling

- Tailwind with tokens from `ui/tokens`. No raw hex values in components.
- Radix for interactive primitives (menus, dialogs, sliders, tooltips, toggles).

### 11.6 Errors and logging

- Asset and content loading errors are caught, reported to the loading store, shown in the UI, and retryable.
- Use a tiny logger wrapper (`lib/log.ts`) with levels; debug logs stripped from production builds.
- Handle `webglcontextlost` / `webglcontextrestored`.

### 11.7 Dependencies

- Add a dependency only when it clearly saves effort or improves quality. It must be **free** (§1.5). Check license (MIT/Apache/BSD/ISC preferred; no GPL in the app bundle unless the owner agrees), maintenance and bundle size first. Note the reason in the PR or commit message.

### 11.8 Git

- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `perf:`, `test:`, `refactor:`), referencing requirement IDs where relevant (`feat(search): fuzzy Latin names [FR-SRCH-02]`).
- Small, focused commits and PRs. Blender sources only via Git LFS; built GLB output goes to GitHub Releases, never into Git or LFS (§4.8).

### 11.9 ADRs

Write a short ADR in `docs/adr/NNNN-title.md` (context, decision, alternatives, consequences) for: stack choices, coordinate frame, ID scheme, transparency method, capping method, LOD, renderer choice, any change to budgets, any license-related decision.

---

## 12. How Claude Code should approach implementation

1. **Read this whole file first.** Then read `docs/adr/` and `docs/content-guide.md` if they exist.
2. **Work phase by phase (§9).** Don't jump ahead to advanced features before the core viewer is excellent. Within a phase, work in thin vertical slices that run end to end (data → engine → UI → test).
3. **Before writing code for a task,** state briefly which requirement IDs it covers and how you'll verify it.
4. **Check open decisions (§13)** before work that depends on them. If a decision blocks you, ask the owner with a concrete recommendation and the trade-offs. If it doesn't block you, build behind an interface or config and keep going.
5. **Never invent anatomy.** Don't make up structure names, Latin terms, relations, or descriptions. If source data is missing, mark it `planned`/missing and tell the owner. If you notice something that looks anatomically wrong, flag it; don't silently "fix" it from memory.
6. **Never add an asset without a license record.** Don't download models from random sites. Use only sources listed in Appendix A or approved by the owner.
7. **Verify library APIs against current documentation** before using them (three.js changes every month). Don't rely on memory for API details. Pin versions.
8. **Measure performance** with the perf overlay and budget report whenever you change rendering, materials, or assets. Report the numbers in your summary.
9. **Keep the architecture rules** in §4.3 and §5 (layer boundaries, no hard-coded anatomy, IDs as the only data-mesh link). If a rule gets in the way, propose an ADR rather than breaking it quietly.
10. **Prefer boring, proven solutions.** No custom shaders, custom loaders or clever abstractions unless a simpler approach has been tried and measured to fall short.
11. **Keep visual quality high.** When a feature can't be done well at 60 fps, say so and propose a reduced scope rather than shipping something janky.
12. **Write tests with the code,** following §10. For 3D visuals, add or update a visual regression baseline and say so.
13. **End each work session with a summary**: what was done (with requirement IDs), what was verified and how, measurements, open questions, and the next suggested step.
14. **Update this file** when the owner makes a decision listed in §13 (move it to "Decided" with the date) or when requirements change. Keep it accurate; it is the project's contract.

### 12.1 First tasks when told to "begin"

1. Set up Phase 0 (§9): monorepo, tooling, CI, app shell, schema package, fixture species.
2. Write ADR 0001 (stack) and ADR 0002 (coordinate frame and origin).
3. Prepare the Phase 1 asset evaluation plan, based on the decided source plan (Appendix A.4), and confirm D-08 (ID scheme) with the owner.
4. Stop and report at the end of Phase 0, before starting Phase 1 asset work.
5. Never set up anything that costs money (§1.5). The owner pays only for the domain.
6. Create `INSTALLED.md` before the first install, and add the `pnpm disk:report` script in Phase 0 (§1.6). Stay under 20 GB total.

---

## 13. Open decisions register

| ID | Decision | Why it matters | Options / notes | Needed by |
|---|---|---|---|---|
| — | No open decisions. | | | |

### Decided

| ID | Decision | Date | Outcome |
|---|---|---|---|
| D-01 | Business model | 2026-12-18 | **Free** for everyone. No paid tiers, ads or accounts. Non-commercial. |
| D-04 | Where assets live | 2026-12-18 | Blender sources in Git LFS (free quota); built GLBs in GitHub Releases; served from Cloudflare Pages (§4.8). Decided as a consequence of the zero budget. |
| D-06 | Share-alike licenses | 2026-12-18 | **Accepted.** Owner left the choice to Claude; BY-SA chosen because the best free models use it and the product is free. Derived meshes are released under CC BY-SA 4.0. NC assets allowed but flagged and isolated (§6.8). |
| D-10 | Primary asset source | 2026-12-18 | **Open 3D Model, then Z-Anatomy** as the whole-body base; **HuBMAP HRA (CC BY 4.0)** for internal organs where better; **BodyParts3D (CC BY 4.0)** as a fallback. Phase 1 confirms per system (Appendix A.4). **Confirmed after Phase 1 (2026-12-17):** proceed without the Open 3D Model (its pages are offline). **Z-Anatomy is the base, pinned at commit `4a317a3` (2026-12-16; CC BY-SA 4.0). Never update Z-Anatomy past this version** (its 2027+ releases are CC BY-NC-SA). **HuBMAP HRA (CC BY 4.0) for organs.** BodyParts3D dropped. **Leave out every part that is non-commercial or has no clear license** (Z-Anatomy kidney, inner ear, brain) until a properly licensed replacement exists. See `docs/phase-1-source-comparison.md`. |
| D-11 | Product name | 2026-12-18 | **Zoatomy.** Use it in the UI title, `<title>`, README, package names (`@zoatomy/…`) and the domain. Logo and brand visuals are still open. |
| D-15 | Owner's operating system | 2026-12-18 | **macOS.** `INSTALLED.md` gives macOS uninstall steps; the reference desktop for testing includes the owner's Mac. |
| D-12 | Budget for assets | 2026-12-18 | **None.** Only the domain name is paid. No purchased or commissioned assets, no paid services (§1.5). |
| D-08 | Structure ID scheme | 2026-12-17 | **Own readable namespaced IDs** (`hs.bone.femur.l`) with FMA and TA2 codes in `externalIds` (§7.4). |
| D-14 | License for the app's own code | 2026-12-17, **reopened 2026-12-26** | 2026-12-17: MIT (`LICENSE` at the repo root). **2026-12-26 (owner review 10): no code licence chosen yet**; the repository stays private at launch and the website no longer states a code licence. **2026-12-27 (owner review 12): the old MIT `LICENSE` file and the `"license": "MIT"` field are removed; no licence applied (GPL-3.0 not applied).** 3D assets keep their own licenses (`LICENSE-ASSETS.md`). **2026-12-28 (owner): GPL-3.0-only for the code** (`LICENSE`); anatomy content and built models CC BY-SA 4.0, HuBMAP-derived models CC BY 4.0 (`LICENSE-ASSETS.md`). |
| D-05 | Who reviews anatomical accuracy | 2026-12-18 | **The owner reviews anatomy personally for now.** Everything stays `reviewStatus: draft` until the owner marks it otherwise; Claude never promotes review status. Revisit before launch (a volunteer anatomist or academic partner is still welcome). |
| D-16 | Repository hosting | 2026-12-17, updated 2026-12-19 | **2026-12-19: a GitHub repository with free GitHub Actions CI**, set up at the start of Phase 4 (before that: local git only). It starts **private** (free; 2,000 Actions minutes a month, CI needs about 5 a run) because the content holds TA2-derived names and codes; it becomes **public once FIPAT's TA2 terms are checked** (pre-launch checklist). The owner creates the repository on github.com and pushes over HTTPS. Commits use the owner's GitHub "noreply" address, never a personal email. **Git LFS still deferred:** large model files (`.blend`, downloads, built GLBs) stay out of git (git-ignored). CI checks the fixture species only, because the human chunks need Blender and the pinned downloads. This overrides the LFS part of §4.8 and §11.8 until changed. **2026-12-26 (owner review 10): the repository stays private at launch; only the website is published.** **2026-12-26 (owner review 11): the source code is to be published at launch from a fresh one-commit copy (`../zoatomy-public-source/`, prepared, not pushed); this repository and its history stay private.** **2026-12-28 (owner): the source is published as a new repository with fresh history (`mRubayet12/zoatomy`, code GPL-3.0-only); the development repository and its history stay private. The built models are a GitHub Release download (`pnpm models:fetch`).** |
| D-07 | Model variants | 2026-12-19, updated 2026-12-24 | **Male only for now; female later.** 2026-12-24: the app states that this body is an adult male (Help, "About this model", from the species data). **A female body is a future project that needs its own body model**: HuBMAP's female organs would need a 0.78 scale and still overlap our male bladder and rectum, so they are not placed in this body (`docs/source-report-reproductive-lymphatic-endocrine.md`). |
| D-09 | Unreviewed content in production | 2026-12-19, **revised 2026-12-26** | 2026-12-19: draft content shown with a "draft" label. **2026-12-26 (owner review 11): no "Draft" badge; a plain line in the info panel and an About section in Help say the content has not been reviewed by an anatomy expert and is not medical advice.** `reviewStatus` is still only changed by the owner (D-05). |
| D-02 | Languages | 2026-12-19 | **English only for the first release.** UI strings stay in the i18n catalog. |
| D-10 (addendum) | Brain | 2026-12-19 | **Use the HuBMAP/Allen Human Reference Atlas brain (CC BY 4.0)** in place of the excluded Z-Anatomy brain. Register it into our skull and meninges; the excluded Z-Anatomy brain is not used. In HuBMAP's male model the Allen hemisphere labelled "L" sits on the subject's right, while that model's other organs follow the body's sides; **the brain geometry is mirrored left↔right on import so each region labelled L sits on the subject's left** (owner, 2026-12-19). This is recorded as a modification and is on the owner's anatomy review list. |
| D-10 (addendum) | Urinary and respiratory | 2026-12-23 | **Urinary system from HuBMAP HRA (CC BY 4.0)**: kidneys, renal pelvis and calyces, ureters, bladder, urethra, placed from HuBMAP's own spine and pelvis onto ours without deformation, each kidney shifted < 1 cm (ADR 0022). **Respiratory system from Z-Anatomy** (lungs, pleura, trachea and segmental bronchi; ADR 0023). HuBMAP's bronchial tree is a possible later upgrade. |
| D-10 (addendum) | Digestive system | 2026-12-23 | **Z-Anatomy throughout; HuBMAP's abdominal organs are not deformed to fit** (owner). Their source body has a much deeper abdomen, so they would stick 4–7 cm through our abdominal wall; HuBMAP stays a possible later upgrade. **Gaps are filled only from existing geometry**: the caecum is cut from Z-Anatomy's ascending colon at the ileocaecal junction; the small-intestine tube is split into jejunum and ileum at about two-fifths/three-fifths of its length, labelled approximate; the right and left colic flexures are **named regions** on the colon meshes (new catalog kind). Sources searched in order: Z-Anatomy, **BodyParts3D** (CC BY 4.0, same body; adds nothing usable: its rectum is Z-Anatomy's "Sigmoid colon" mesh), the Open 3D Model (offline, HTTP 503). Caveats cite the 1911 *Encyclopædia Britannica* (public domain). **No anal canal** in any source: a known gap. **Owner review, 2026-12-23:** approved. Z-Anatomy's "Sigmoid colon" mesh is renamed **Rectum** (TA2, FMA14544, with a note about the source label); the descending colon's part below the pelvic brim (measured from our skeleton) is the **Sigmoid colon**, boundary approximate. BodyParts3D files deleted after recording URL, version and checksums in the ADR. ADR 0024. |
| D-10 (addendum) | Male reproductive system | 2026-12-24 | **Z-Anatomy** (owner): testes, epididymides, ductus deferentes, ejaculatory ducts, seminal glands, prostate, corpus cavernosum, corpus spongiosum, glans penis. Provenance checked per part (BodyParts3D-derived or Z-Anatomy's own curves; none credited to an outside model). The male urethra (HuBMAP) belongs to both the urinary and reproductive systems; the scrotum is a named region of the skin. **Prostate choice pending:** HuBMAP's prostate (placed with the urinary frame) surrounds our prostatic urethra, Z-Anatomy's sits about 20 mm lower; Z-Anatomy's is used until the owner chooses. No bulbourethral glands in any source (known gap). ADR 0027. |
| D-10 (addendum) | Prostate, endocrine | 2026-12-24 | **Prostate: HuBMAP's** (same frame as our bladder; simplified to about 20 k triangles); the seminal glands and ducts stay Z-Anatomy's until the owner chooses (comparison shown). The urethra end beyond the glans is hidden by default (the join test failed). **Endocrine system from Z-Anatomy** (pituitary, thyroid, parathyroids, suprarenals; provenance verified against BodyParts3D, ADR 0028); the pancreas, testes, pineal body and hypothalamus get a second system instead of being duplicated. |
| D-10 (addendum) | Lymphatic system | 2026-12-24 | **Z-Anatomy** lymphoid organs: about 158 lymph nodes in regional groups, spleen, thymus (also endocrine), palatine tonsils. Provenance: none credited to an outside model. **No lymphatic vessels in any free source** (thoracic duct, cisterna chyli, trunks): known gaps, stated in the system's note. ADR 0029. |
| D-10 (addendum) | Seminal glands, ducts, eye | 2026-12-24 | **HuBMAP seminal glands and ejaculatory ducts** (Z-Anatomy's sat low against the HuBMAP prostate). **Ductus deferens: Z-Anatomy's kept**; HuBMAP's end part meets it within 3 mm on the left only, so options A/B/C are with the owner (ADR 0027). **Eye:** zonular fibres and vitreous drawn dark in the normal view, natural colours when selected or isolated (`naturalPreset`, ADR 0026). **Frame time:** compare uncapped with uncapped and vsync with vsync; the probe now reports CPU and GPU time per frame. |
| D-10 (addendum) | Urethra, ductus deferens (final) | 2026-12-24 | **Urethra:** HuBMAP prostatic and membranous parts + **Z-Anatomy's own spongy urethra** (checked inside the penis); HuBMAP's spongy part left out; 5 mm gap at the bulb noted. **Ductus deferens option C:** HuBMAP's duct side labels corrected by position; left spliced (Z-Anatomy from the epididymis, HuBMAP end part, join approximate); right stays Z-Anatomy's (HuBMAP's passes through the ileum). ADR 0027. Owner review 5 also: brain sides in names, toes named as toes (TA2), faint skeleton context for lymphatic/endocrine viewed alone (ADR 0031), HuBMAP bronchi tested and not swapped (ADR 0032). **Every performance number states its method** (uncapped or vsync, scene, window, tier, runs). |
| D-10 (addendum) | Ductus deferens, known limits (review 6) | 2026-12-24 | **Z-Anatomy's ductus deferens on both sides** (HuBMAP's left duct is 0.3 mm thick and turns back on itself in the source; a redraw along its path stayed kinked). Gaps to the seminal glands are known limitations. HuBMAP's swapped duct labels confirmed. **Containment failures and the placement list (bursae, sheaths, kidneys) are accepted known limitations;** the containment check fails only on new or worse ones. ADR 0027, 0030. |
| D-10 (addendum) | Discs, skin, TA2 rows (review 7) | 2026-12-25 | **Intervertebral discs** from Z-Anatomy's joints collection (CC BY-SA 4.0, no outside model credited), TA2 with the level in brackets (ADR 0037); the other joint parts (menisci, pubic symphysis, ligaments…) are listed for the owner, not imported. **TA2.csv rows after 7112 are Z-Anatomy's own** and are not used as TA2 codes or Latin. **Skin:** the dorsal toe tiles were dropped by the remesh (no solidify in the source) and are restored; opaque skin is drawn 9 mm in front of what pokes through it (display only, outer wall only, `surfaceLift`); `pnpm assets:check:skin` lists the crossings (ADR 0036). |
| D-10 (addendum) | Joints, regions, TA2 fallback (review 8) | 2026-12-26 | **Joint parts from Z-Anatomy** (CC BY-SA 4.0; no joint group credited to an outside model): menisci, labra, articular discs, pubic symphysis and the interpubic disc with the skeleton; **ligaments and joint capsules as two new systems**, off by default (ADR 0039). Nuclei pulposi, membranes, triradiate cartilages, fat pads and the sacrococcygeal symphysis left out. Lateral temporomandibular ligament side labels follow position (swapped in the source). **Body regions** per structure from the pipeline (ADR 0040). **Straight and occipital sinuses** left out of cross-sections (their source paths run through the brainstem). Brain–cord offset measured, options with the owner (ADR 0021). |
| D-10 (addendum) | Review 9 | 2026-12-26 | **Spinal cord: kept as is, no tilt** (owner); notes on the medulla and the cord say the two source models don't line up exactly. Toenail edges accepted as a source limit. Arms and pelvis stay unlabelled on a phone's full-body view (labelled when zoomed). **Sacrococcygeal symphysis** imported (Z-Anatomy joints; bridges the 4.8 mm sacrum–coccyx gap). **No patellar ligament in the source** (only its attachment areas). **No TA2 codes and no TA2-based order anywhere in the build or the content** (owner: the TA2-free build is the default and the one published; names and the TA2 citation stay). ADR 0042. |
| D-03 | Analytics | 2026-12-26 | **None for launch** (owner review 10). |
| D-13 | Offline / installable (PWA) | 2026-12-26 | **Not for launch** (owner review 10). |
| D-10 (addendum) | Review 10 | 2026-12-26 | **Launch scope** (owner): one cutting plane, no peel control, no analytics, no offline use; repository private at launch, website published; hosting next round. **Our own tree** (system → body region → structure); **muscle relations from Z-Anatomy's own data** (doubtful ones held back); **56 descriptions adapted from Wikipedia**; coronal cuts seen from the front; skin's inside a muted skin tone; notes for structures the source lacks. ADR 0043. |
| D-10 (addendum) | Review 13 | 2026-12-27 | **Eyeballs shown with the skin** (display rule, not a system change). **Left/right parts show their pair group's description**, labelled. **Six source objects without a side suffix** paired with their twin by position. Kidney note shortened (reason kept in ADR 0045). The sliver in front of the ears is a hole in the source skin; not closed (it would need invented geometry). ADR 0046. |
| D-10 (addendum) | Review 12 | 2026-12-27 | **Publishing is for later** (no deploy, repository private, no launch-step work for now). **Z-Anatomy's four intrarenal vessels dropped** (they lie inside the CC BY-NC kidney Z-Anatomy used as a reference); note on each kidney; the kidneys keep their reviewed place (fixed shift). **All 56 descriptions approved** with five edits from the linked articles. Serratus anterior: the source lacks the left 2nd and 9th rib areas (noted). Whole-name brackets dropped; number order in the tree and relations; notes after the description; Help has an About tab. ADR 0045. |
| D-10 (addendum) | Review 11 | 2026-12-26 | **TA2 blocker resolved by owner decision, not legal advice.** Reversed muscle attachments under a neutral "Attachments" heading, doubtful ones hidden; doubtful innervation hidden. Heart: the source's mitral posterior leaflet shown under the heart; missing heart parts noted. No "Draft" badge (D-09 revised). Source to be published at launch (D-16). ADR 0044. |

---

## 14. Appendix A: Anatomical asset source research

Researched on 2026-12-18. **Licenses can change. Re-verify every license at the source before importing, and record what you found in the registry.** This is not legal advice; a lawyer should review the final asset licensing before launch.

### A.1 Open-licensed candidates

| Source | What it is | License (as found) | Strengths | Concerns |
|---|---|---|---|---|
| **BodyParts3D** (DBCLS, Japan) — [license page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) | Whole-body human model segmented from MRI of one adult male, about 1,500+ parts, keyed to **FMA IDs** | **CC BY 4.0** (current license page; older releases were CC BY-SA 2.1 Japan). Attribution: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International". Some parts may be excluded from the license; check. | Permissive license, commercial use allowed with attribution; FMA keys make ID mapping easy; whole-body coverage | Dated (2000s-era) meshes; topology and smoothness below "premium"; some anatomical inaccuracies are documented by later projects; male only |
| **Z-Anatomy** — [models repo](https://github.com/Z-Anatomy/Models-of-human-anatomy), [Blender template](https://github.com/Z-Anatomy/The-blend) | Blender-based open atlas derived from BodyParts3D, heavily reworked, with labels and many added structures | **CC BY-SA 4.0**. Contains some **non-commercial** parts (inner ear model CC BY-NC-SA 4.0, kidney model CC BY-NC 4.0) that must be excluded for commercial use. Definitions come from Wikipedia (CC BY-SA 3.0) | Much better quality and coverage than raw BodyParts3D; already in Blender; organized hierarchy | Share-alike (D-06); mixed licenses inside; Wikipedia text not usable without BY-SA; male only |
| **Open 3D Anatomical Model** (Dutch/Belgian anatomy departments) — [project page](https://anatomytool.org/node/63904) | Builds on Z-Anatomy; meshes corrected by anatomists; adds ligaments, fascia, cartilage, limb vessels and nerves | **CC BY SA** model; web viewer **GPL-3** (don't reuse the viewer code in our app) | Anatomist-reviewed corrections — the most accuracy-focused open option | Work in progress: as of mid-2025 skeleton, trunk/limb muscles, limbs and male pelvis largely done; internal organs, head/neck and female organs planned for late 2025–mid 2026. **Check current status.** Share-alike |
| **HuBMAP Human Reference Atlas — CCF 3D Reference Object Library** — [library page](https://hubmapconsortium.github.io/ccf/pages/ccf-3d-reference-library.html) | Organ models (heart, kidney, liver, lungs, brain, intestines, spleen, thymus, pancreas, bladder, ureter, eye, knee, lymph node, spinal cord, skin, vasculature, uterus, ovary, prostate, placenta…) built from the **Visible Human male and female** datasets | **CC BY 4.0** | Permissive; GLB already; both sexes for most organs; scientifically curated, with ontology IDs (Uberon) | Organ-focused, not a complete whole-body atlas; consistent placement across organs needs checking; detail varies by organ |
| **Segmented Internal Organs of the Visible Human Male (SIO)** — [announcement](https://www.virtual-body.org/news/3d-anatomy-model-published-under-cc-license/) | Voxel segmentation of torso organs, 200+ objects | **CC BY** (commercial use allowed) | Permissive; good organ coverage of the torso | Voxel TIFF data — would need surface extraction, smoothing and cleanup in Blender; significant work |
| **Open Anatomy Project** (SPL, Harvard) — [site](https://openanatomy.org/) | Atlases such as the SPL/NAC brain atlas | Varies per atlas; check each | High-quality brain and head atlases | Region-specific; licenses vary; mostly label maps for Slicer |
| **Visible Human Project** (US NLM) | Original cryosection, CT and MRI data of a male and a female | NLM made the data freely available without a license agreement (verify current terms) | Raw ground truth for building or checking models | Raw imaging data only; huge effort to segment |
| **NIH 3D** ([3d.nih.gov](https://3d.nih.gov/collections/40)) | Repository with HRA models and other anatomy | Per-model licenses | | Varies per model |

### A.2 Commercial candidates — **out of scope** (zero budget, §1.5)

Listed only so they aren't re-researched. Do not use them.

- **Medical 3D model vendors** (for example Zygote Media Group, which licenses detailed human anatomy models for commercial products). Expect high quality and full coverage, but license fees, redistribution limits, and contract terms on web delivery (glTF in a browser can be extracted by users; the license must allow that).
- **Marketplaces** (CGTrader, TurboSquid and similar). Quality and accuracy vary a lot; some listings are AI-generated. Only buy with a license that explicitly allows embedding in an interactive web app, and validate anatomy before buying in volume.
- **Commissioned work** from medical 3D artists: not possible (D-12: no budget). Quality gaps are closed by our own Blender work.

### A.3 Terminology and ontology sources

- **Terminologia Anatomica 2 (TA2)** — FIPAT. The official naming standard. Check the license for reusing the term list in a product before bulk import. (Z-Anatomy ships a `TA2.csv`; check where it came from and its terms.)
- **Foundational Model of Anatomy (FMA)** — human anatomy ontology; BodyParts3D is keyed to it. Check its current license and maintenance status.
- **Uberon** — cross-species anatomy ontology (useful for future multi-species homology). Check license (has historically been open, CC BY).

### A.4 Recommended evaluation approach (Phase 1)

1. Download the candidates above into isolated folders; record versions and licenses in the registry as `evaluation` status.
2. In Blender, compare the same structures (e.g. skull, pelvis, heart, brachial plexus, hand) across sources for accuracy, mesh quality, completeness and consistency.
3. Check that pieces from different sources line up in one body (scale, pose, position) — mixing sources is likely, and alignment is the main hidden cost.
4. Estimate the cleanup effort per system.
5. Write a comparison per system that confirms or adjusts the decided plan below, and report it to the owner.

**Decided source plan (D-10):**

1. **Base for the whole body:** the **Open 3D Anatomical Model** wherever it covers a system (anatomist-corrected), otherwise **Z-Anatomy**. Both CC BY-SA. Check the Open 3D Model's progress first: internal organs, head/neck and female organs were planned for late 2025 to mid 2026.
2. **Internal organs:** compare with **HuBMAP HRA** organs (CC BY 4.0, GLB, male and female) and use whichever is more accurate and detailed after alignment.
3. **Fallback:** **BodyParts3D** (CC BY 4.0) for any structure missing from the above.
4. **Female variant (D-07):** the HRA female organs are the main free source. A complete female body is likely to have gaps; report them rather than filling them with invented geometry.
5. **Exclude Z-Anatomy's NC models** (inner ear, kidney) if an equivalent BY or BY-SA model exists (e.g. HRA kidney, CC BY 4.0).
6. **Premium look** comes from our own Blender work: cleanup, smoothing, consistent topology, normal maps, and good materials and lighting (§6.4). That is where the visual quality must be earned.

---

## 15. Appendix B: Glossary

- **Structure:** any named anatomical entity in the catalog (a bone, muscle, nerve, organ, or a group such as "Skull").
- **System:** a top-level functional grouping defined per species (e.g. skeletal).
- **Grouping:** one navigation tree over structures (by system, by region).
- **Chunk:** one GLB file containing meshes for part of a system.
- **Structure ID:** the stable identifier that links catalog data to a mesh node.
- **Isolation:** showing only selected structures (optionally with a faint ghost of the rest).
- **X-ray mode:** making non-selected systems semi-transparent.
- **Capping:** filling the cut face of a cross-section so a sliced structure looks solid.
- **TA2:** Terminologia Anatomica, 2nd edition. **FMA:** Foundational Model of Anatomy. **Uberon:** cross-species anatomy ontology.
- **LOD:** level of detail (lower-polygon version of a mesh for distance or weak devices).
- **ADR:** Architecture Decision Record.
