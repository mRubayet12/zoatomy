import type { Intersection, Material, Mesh, Plane, Raycaster } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { isCutSystem } from "@/lib/cut";
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import type { StructureRegistry } from "../registry/StructureRegistry";

/**
 * First ray hit that is actually drawn (ADR 0035): with a cross-section on, hits on the cut-away
 * side of the plane, on structures of a cut system, are skipped; a hit just in front of an opaque
 * lifted surface goes to the surface (ADR 0036). Used by picking, hover and labels.
 */
export function firstVisibleHit(
  raycaster: Raycaster,
  meshes: Mesh[],
  registry: StructureRegistry,
  plane: Plane,
): Intersection | undefined {
  return underLiftedSurface(raycaster, meshes, firstDrawnHit(raycaster, meshes, registry, plane));
}

const liftOf = (o: unknown): number =>
  ((o as Mesh).material as Material | undefined)?.userData?.surfaceLift ?? 0;

/**
 * An opaque outer surface (e.g. skin) is drawn in front of whatever pokes through it by less than
 * its lift (ADR 0036), so a hit on such a structure just in front of it picks the surface instead.
 */
function underLiftedSurface(
  raycaster: Raycaster,
  meshes: Mesh[],
  hit: Intersection | undefined,
): Intersection | undefined {
  if (!hit || liftOf(hit.object)) return hit;
  const lifted = meshes.filter((m) => liftOf(m) > 0);
  if (!lifted.length) return hit;
  const before = raycaster.firstHitOnly;
  raycaster.firstHitOnly = true;
  const surface = raycaster.intersectObjects(lifted, false)[0];
  raycaster.firstHitOnly = before ?? false;
  return surface && surface.distance - hit.distance <= liftOf(surface.object) ? surface : hit;
}

function firstDrawnHit(
  raycaster: Raycaster,
  meshes: Mesh[],
  registry: StructureRegistry,
  plane: Plane,
): Intersection | undefined {
  const cut = useToolsStore.getState().cut;
  if (!cut.active) return raycaster.intersectObjects(meshes, false)[0];
  const catalog = useSpeciesStore.getState().catalog;
  const index = catalog ? getCatalogIndex(catalog) : null;
  const before = raycaster.firstHitOnly;
  raycaster.firstHitOnly = false;
  const hits = raycaster.intersectObjects(meshes, false);
  raycaster.firstHitOnly = before ?? false;
  return hits.find((h) => {
    if (plane.distanceToPoint(h.point) >= 0) return true;
    const id = registry.idForObject(h.object);
    const systems = id ? index?.get(id)?.systems : undefined;
    return !systems || !isCutSystem(cut, systems);
  });
}
