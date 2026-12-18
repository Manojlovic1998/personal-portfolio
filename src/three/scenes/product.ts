import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadGLTF, modelUrl } from "../core/assets";
import type { SceneContext, SceneInstance } from "../core/types";
import { addLights, onBreakpoint, setTouchScroll } from "./shared";

export interface ProductOptions {
  model: string;
  scale: number;
  position?: [number, number, number];
  camera: [number, number, number];
  lights?: { ambient: number; main: number };
}

/** A slowly turning product model the visitor can drag around. */
export const createProductScene = async (
  ctx: SceneContext,
  options: ProductOptions,
): Promise<SceneInstance> => {
  const { scene, camera, element, reducedMotion } = ctx;

  camera.position.set(...options.camera);
  addLights(scene, options.lights?.ambient, options.lights?.main);

  const gltf = await loadGLTF(modelUrl(options.model));
  const model = gltf.scene.children[0];
  model.scale.setScalar(options.scale);
  if (options.position) model.position.set(...options.position);
  scene.add(model);

  const controls = new OrbitControls(camera, element);
  controls.enableDamping = true;
  controls.autoRotate = !reducedMotion;
  // Wheel and right-drag are left to the page: zoom used to hijack scrolling
  // over the model, and panning could push the model out of view.
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.update();
  ctx.onDispose(() => controls.dispose());

  onBreakpoint(
    ctx,
    () => setTouchScroll(element, true),
    () => setTouchScroll(element, false),
  );

  return { update: (dt) => controls.update(dt) };
};
