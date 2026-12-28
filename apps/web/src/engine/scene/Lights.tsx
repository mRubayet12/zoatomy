import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  BackSide,
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
} from "three";

/** Soft area lights for the studio environment: [color, intensity, position, size]. */
const PANELS: [string, number, [number, number, number], [number, number]][] = [
  ["#fff8ef", 2.6, [-3, 4, 4], [6, 4]], // large soft key, front-left-above
  ["#f4f7ff", 1.6, [5, 1.5, 2], [5, 6]], // broad fill from the right: soft, even shading
  ["#ffffff", 0.9, [0, 1, 6], [8, 6]], // front wash, lifts the shadow side
  ["#ffffff", 2.2, [0, 3, -5], [8, 3]], // broad rim from behind
  ["#e6eeff", 2.6, [-4.5, 2, -3.5], [1.2, 7]], // left rear strip: silhouette edge
  ["#fff4e6", 2.2, [4.5, 2, -3.5], [1.2, 7]], // right rear strip: silhouette edge
  ["#e3ddd0", 0.6, [0, -3, 0], [10, 10]], // soft floor bounce
];

/** Builds a prefiltered studio environment map from a few emissive panels (no HDRI file). */
function bakeStudio(pmrem: PMREMGenerator) {
  const scene = new Scene();
  const room = new Mesh(
    new BoxGeometry(14, 10, 14),
    new MeshBasicMaterial({ color: new Color("#1c1f26"), side: BackSide }),
  );
  scene.add(room);
  for (const [color, intensity, pos, [w, h]] of PANELS) {
    const panel = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity) }),
    );
    panel.position.set(...pos);
    panel.lookAt(0, 1, 0);
    scene.add(panel);
  }
  const rt = pmrem.fromScene(scene, 0.04);
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  return rt;
}

/**
 * Studio lighting (CLAUDE.md §6.4): image-based lighting from a procedurally baked environment
 * (rendered once at startup; nothing downloaded), plus one soft key light. No shadows.
 */
export function Lights() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const rt = bakeStudio(pmrem);
    scene.environment = rt.texture;
    scene.environmentIntensity = 1.15;
    invalidate();
    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, invalidate]);

  return (
    <>
      {/* Soft key from front-left-above */}
      <directionalLight position={[-2.5, 4, 3.5]} intensity={1.3} color="#fff6ea" />
      {/* Cool back light so silhouettes separate from the dark background */}
      <directionalLight position={[1.5, 3.5, -4]} intensity={1.35} color="#dfe8ff" />
      <hemisphereLight args={["#f6f3ec", "#2a2f38", 0.35]} />
    </>
  );
}
