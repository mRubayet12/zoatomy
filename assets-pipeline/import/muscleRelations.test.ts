import { describe, expect, it } from "vitest";
import { muscleRelations, type HoldBack, type RelationsExport } from "./muscleRelations.ts";

const data: RelationsExport = {
  nerveCollections: ["Sciatic nerve", "Tibial nerve", "Femoral nerve", "Phrenic nerve", "Twig"],
  nerveParent: { "Tibial nerve": "Sciatic nerve" },
  muscles: [
    { name: "Soleus muscle.l", collections: ["Muscles", "Sciatic nerve", "Tibial nerve"] },
    { name: "Sartorius muscle.r", collections: ["Femoral nerve"] },
    { name: "Diaphragm", collections: ["Phrenic nerve", "Twig"] },
  ],
  areas: [
    // Named left but lying on the right, on the right tibia: the right muscle.
    { name: "Soleus muscle.ol", parent: "Tibia.r", centre: [-0.1, 0.4, 0] },
    { name: "Sartorius muscle.er", parent: "Tibia.r", centre: [-0.1, 0.45, 0] },
    { name: "Masseter.ol", parent: "Zygomatic bone.l", centre: [0.05, 1.6, 0] },
    { name: "Soleus muscle.e1l", parent: "Calcaneus.l", centre: [0.1, 0.05, 0] },
  ],
  reference: { "Femur.l": [0.09, 0.6, 0], "Femur.r": [-0.09, 0.6, 0] },
};
const objectIds = new Map(
  Object.entries({
    "Soleus muscle.l": "m.soleus.l",
    "Soleus muscle.r": "m.soleus.r",
    "Sartorius muscle.r": "m.sartorius.r",
    Diaphragm: "m.diaphragm",
    "Tibial nerve.l": "n.tibial.l",
    "Sciatic nerve.l": "n.sciatic.l",
    "Femoral nerve.r": "n.femoral.r",
    "Phrenic nerve.l": "n.phrenic.l",
    "Phrenic nerve.r": "n.phrenic.r",
    "Tibia.r": "b.tibia.r",
    "Calcaneus.l": "b.calcaneus.l",
    "Zygomatic bone.l": "b.zygomatic.l",
  }),
);
const run = (holdBack: HoldBack[] = []) =>
  muscleRelations({
    data,
    objectIds,
    keptGroups: new Map(),
    known: new Set(objectIds.values()),
    isMuscle: (id) => id.startsWith("m."),
    holdBack,
  });

describe("muscle relations from Z-Anatomy (owner review 10)", () => {
  const out = run();
  const has = (from: string, type: string, to: string) =>
    out.relations.some((r) => r.from === from && r.type === type && r.to === to);
  it("takes innervation from the nerve collection, the most specific nerve, on the muscle's side", () => {
    expect(has("m.soleus.l", "innervated_by", "n.tibial.l")).toBe(true);
    expect(has("m.soleus.l", "innervated_by", "n.sciatic.l")).toBe(false);
    expect(out.prunedTrunks).toEqual([
      { muscle: "m.soleus.l", kept: "Tibial nerve", dropped: "Sciatic nerve" },
    ]);
    expect(has("m.sartorius.r", "innervated_by", "n.femoral.r")).toBe(true);
    // A midline muscle: both sides; a nerve collection with no nerve structure is reported.
    expect(has("m.diaphragm", "innervated_by", "n.phrenic.l")).toBe(true);
    expect(has("m.diaphragm", "innervated_by", "n.phrenic.r")).toBe(true);
    expect(out.nerveWithoutStructure).toEqual(["Twig"]);
  });
  it("takes origin and insertion from the attachment areas, side from position", () => {
    expect(has("m.soleus.r", "origin", "b.tibia.r")).toBe(true);
    expect(has("m.soleus.l", "origin", "b.tibia.r")).toBe(false);
    expect(out.sideFixed.map((s) => s.area)).toEqual(["Soleus muscle.ol"]);
    expect(has("m.sartorius.r", "insertion", "b.tibia.r")).toBe(true);
    expect(has("m.soleus.l", "insertion", "b.calcaneus.l")).toBe(true);
  });
  it("leaves out an area whose muscle has no structure", () => {
    expect(out.leftOut).toEqual([{ area: "Masseter.ol", reason: 'no structure for "Masseter"' }]);
  });
  it("holds back listed relations for review", () => {
    const held = run([{ muscle: "m.soleus", types: ["origin"], reason: "check" }]);
    expect(held.relations.some((r) => r.type === "origin" && r.from.startsWith("m.soleus"))).toBe(
      false,
    );
    expect(held.heldBack).toEqual([
      { from: "m.soleus.r", type: "origin", to: "b.tibia.r", reason: "check" },
    ]);
  });
});

describe("neutral attachments (owner review 11)", () => {
  it("lists the bones under one neutral type and leaves out the doubtful ones", () => {
    const out = muscleRelations({
      data,
      objectIds,
      keptGroups: new Map(),
      known: new Set(objectIds.values()),
      isMuscle: (id) => id.startsWith("m."),
      neutral: [{ muscle: "m.soleus", hide: ["b.calcaneus"], reason: "doubtful" }],
    });
    const soleus = out.relations.filter(
      (r) => r.from.startsWith("m.soleus") && r.type !== "innervated_by",
    );
    expect(soleus).toEqual([{ from: "m.soleus.r", type: "attachment", to: "b.tibia.r" }]);
    expect(out.hiddenAttachments).toEqual([
      { from: "m.soleus.l", type: "insertion", to: "b.calcaneus.l", reason: "doubtful" },
    ]);
  });
});
