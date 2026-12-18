import {
  AnimationMixer,
  Bone,
  MathUtils,
  Mesh,
  type Object3D,
  PlaneGeometry,
  ShadowMaterial,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadGLTF, modelUrl } from "../core/assets";
import { clamp, damp } from "../core/math";
import type { SceneContext, SceneInstance } from "../core/types";
import { addLights, onBreakpoint, setTouchScroll } from "./shared";

/** Bones the idle clip must not animate, because the pointer drives them. */
const POINTER_DRIVEN_BONES = new Set([
  "mixamorigSpine",
  "mixamorigSpine1",
  "mixamorigSpine2",
  "mixamorigNeck",
]);

interface Joint {
  bone: Bone;
  /** Max rotation in degrees. */
  limit: number;
  current: { x: number; y: number };
  target: { x: number; y: number };
}

/** How quickly the head and waist catch up with the pointer. */
const JOINT_RESPONSIVENESS = 8;

/**
 * Rotation (in degrees) for a joint looking toward the pointer, relative to
 * the centre of `element`: further from the centre turns further, up to
 * `limit` (half of it when looking up).
 */
const pointerDegrees = (
  pointerX: number,
  pointerY: number,
  limit: number,
  element: HTMLElement,
) => {
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const x =
    pointerX <= centerX
      ? -limit * ((centerX - pointerX) / centerX)
      : limit * ((pointerX - centerX) / centerX);
  const y =
    pointerY <= centerY
      ? -limit * 0.5 * ((centerY - pointerY) / centerY)
      : limit * ((pointerY - centerY) / centerY);

  return { x: clamp(x, -limit, limit), y: clamp(y, -limit, limit) };
};

const setShadows = (model: Object3D, enabled: boolean) => {
  model.traverse((object) => {
    if (object instanceof Mesh) {
      object.castShadow = enabled;
      object.receiveShadow = enabled;
    }
  });
};

export default async function createAvatarScene(
  ctx: SceneContext,
): Promise<SceneInstance> {
  const { scene, camera, element, renderer, reducedMotion } = ctx;

  camera.position.set(2.3, 0, 0);
  renderer.shadowMap.enabled = true;
  const { mainLight } = addLights(scene);
  mainLight.castShadow = true;

  const gltf = await loadGLTF(modelUrl("avatar"));
  const model = gltf.scene.children[0];
  model.position.set(0, -0.9, 0);
  model.rotation.z = MathUtils.degToRad(-90);
  scene.add(model);

  // Idle animation, minus the bones that follow the pointer.
  const mixer = new AnimationMixer(model);
  const clip = gltf.animations[0];
  if (clip) {
    clip.tracks = clip.tracks.filter(
      (track) => !POINTER_DRIVEN_BONES.has(track.name.split(".")[0]),
    );
    mixer.clipAction(clip).play();
    mixer.update(0);
  }

  const joints: Joint[] = [];
  model.traverse((object) => {
    if (!(object instanceof Bone)) return;
    const limit =
      object.name === "mixamorigNeck"
        ? 45
        : object.name === "mixamorigSpine1"
          ? 20
          : 0;
    if (limit)
      joints.push({
        bone: object,
        limit,
        current: { x: 0, y: 0 },
        target: { x: 0, y: 0 },
      });
  });

  // Soft shadow on an invisible floor.
  const floor = new Mesh(
    new PlaneGeometry(5000, 5000),
    new ShadowMaterial({ opacity: 0.1 }),
  );
  floor.rotation.x = MathUtils.degToRad(-90);
  floor.position.set(0, -0.9, 0);
  floor.receiveShadow = true;
  scene.add(floor);

  const controls = new OrbitControls(camera, element);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.update();
  controls.saveState();
  ctx.onDispose(() => controls.dispose());

  const onPointerMove = (event: MouseEvent) => {
    for (const joint of joints) {
      const degrees = pointerDegrees(
        event.clientX,
        event.clientY,
        joint.limit,
        element,
      );
      joint.target.x = degrees.x;
      joint.target.y = degrees.y;
    }
  };
  ctx.onDispose(() => document.removeEventListener("mousemove", onPointerMove));

  onBreakpoint(
    ctx,
    // Small screens: drag to turn the avatar; head tracking off.
    () => {
      setTouchScroll(element, true);
      controls.enabled = true;
      document.removeEventListener("mousemove", onPointerMove);
      for (const joint of joints) {
        joint.target = { x: 0, y: 0 };
        joint.current = { x: 0, y: 0 };
      }
      setShadows(model, false);
    },
    // Larger screens: fixed camera; head and waist follow the pointer.
    () => {
      setTouchScroll(element, false);
      controls.enabled = false;
      controls.reset();
      document.addEventListener("mousemove", onPointerMove);
      setShadows(model, true);
    },
  );

  return {
    update: (dt) => {
      if (!reducedMotion) mixer.update(dt);
      for (const joint of joints) {
        joint.current.x = damp(
          joint.current.x,
          joint.target.x,
          JOINT_RESPONSIVENESS,
          dt,
        );
        joint.current.y = damp(
          joint.current.y,
          joint.target.y,
          JOINT_RESPONSIVENESS,
          dt,
        );
        joint.bone.rotation.y = MathUtils.degToRad(joint.current.x);
        joint.bone.rotation.x = MathUtils.degToRad(joint.current.y);
      }
      controls.update(dt);
    },
  };
}
