import { useEffect, useState } from "react";
import { ContactShadows } from "@react-three/drei";
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { useEngine } from "./EngineContext";

/**
 * Soft contact shadow on the floor under the model (visual quality pass, ADR 0006).
 * Rendered once (frames=1) and re-rendered only when the set of visible structures changes, so it
 * costs nothing per frame. Loaded lazily with post-processing. Hidden during a cross-section: looking
 * down into a cut, the shadow plane's far edge showed as a diagonal line behind the legs (owner
 * review 7), and it would also be the shadow of the parts that are cut away.
 */
export default function Staging() {
  const { registry } = useEngine();
  // Hidden during a cross-section or an exploded view (the parts leave the floor).
  const cutting = useToolsStore((s) => s.cut.active || s.explode.amount > 0);
  const [version, setVersion] = useState(0);
  const [floor, setFloor] = useState<{ y: number; x: number; z: number; size: number } | null>(
    null,
  );

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const s = registry.boundingSphere();
        // The species' floor when it declares one (the soles for humans), so a system shown on its
        // own doesn't get a floor right under it; otherwise the lowest loaded structure.
        let minY = useSpeciesStore.getState().catalog?.manifest.anatomicalFrame.floor ?? Infinity;
        if (!Number.isFinite(minY))
          for (const e of registry.entries()) minY = Math.min(minY, e.box.min.y);
        if (s && Number.isFinite(minY))
          setFloor({ y: minY - 0.002, x: s.center.x, z: s.center.z, size: s.radius * 2.4 });
        setVersion((v) => v + 1);
      }, 150);
    };
    refresh();
    const unsubs = [registry.subscribe(refresh), useVisibilityStore.subscribe(refresh)];
    return () => {
      clearTimeout(t);
      unsubs.forEach((u) => u());
    };
  }, [registry]);

  if (!floor || cutting) return null;
  return (
    <ContactShadows
      key={version}
      frames={1}
      position={[floor.x, floor.y, floor.z]}
      scale={floor.size}
      far={floor.size * 0.35}
      resolution={512}
      blur={2.2}
      opacity={0.82}
      color="#04060a"
    />
  );
}
