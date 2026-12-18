import {
  type AnimationAction,
  AnimationMixer,
  Bone,
  Euler,
  Group,
  LoopOnce,
  MathUtils,
  Mesh,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  ShadowMaterial,
  Vector2,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadGLTF, modelUrl } from "../core/assets";
import { clamp, damp } from "../core/math";
import type { SceneContext, SceneInstance } from "../core/types";
import { addLights, onBreakpoint, setTouchScroll, watchTheme } from "./shared";

/** Clips the avatar plays when clicked, picked at random (never twice in a row). */
const CLICK_REACTIONS = ["nod", "thumbs-up", "shrug"];
/** Seconds without any reaction before the avatar looks around on its own. */
const IDLE_VARIETY_AFTER = [14, 22] as const;
/** Crossfade between clips, in seconds. */
const FADE = 0.4;
/** The greeting wave plays once per browser session. */
const GREETED_KEY = "avatar-greeted";
/** As the hero scrolls away the avatar turns toward the content (degrees)… */
const SCROLL_TURN = 22;
/** …and looks down at it (degrees, added to the neck). */
const SCROLL_LOOK_DOWN = 14;
/** Coming back to the top after scrolling well past: a wave, at most this often (s). */
const WELCOME_BACK_COOLDOWN = 30;

interface Joint {
  bone: Bone;
  /** The bone's pose from the clips, before the look offset is added. */
  base: Quaternion;
  /** Max rotation in degrees. */
  limit: number;
  current: { x: number; y: number };
  target: { x: number; y: number };
}

/** How quickly the head and waist catch up with the pointer. */
const JOINT_RESPONSIVENESS = 8;
/** Share of the head tracking kept while a reaction clip plays. */
const LOOK_WEIGHT_DURING_REACTION = 0.25;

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
  const { mainLight } = addLights(ctx);
  mainLight.castShadow = true;

  const gltf = await loadGLTF(modelUrl("avatar"));
  const model = gltf.scene.children[0];
  model.position.set(0, -0.9, 0);
  model.rotation.z = MathUtils.degToRad(-90);
  // Turning happens on this pivot (world up axis), not on the model itself.
  const rig = new Group();
  rig.add(model);
  scene.add(rig);

  // Animation: the idle clip loops; reactions crossfade over it and back.
  // Head tracking is added on top of whatever the clips do (see update).
  const mixer = new AnimationMixer(model);
  const actions = new Map<string, AnimationAction>();
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    if (clip.name !== "idle") {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    actions.set(clip.name, action);
  }
  const idle = actions.get("idle") ?? [...actions.values()][0];
  idle?.play();
  mixer.update(0);

  let current: AnimationAction | undefined;
  let lastReaction = "";
  let sinceReaction = 0;
  let nextIdleVariety = MathUtils.randFloat(...IDLE_VARIETY_AFTER);

  /** Plays a one-off clip by name. Ignored while another one is playing. */
  const react = (name: string) => {
    const action = actions.get(name);
    if (!action || !idle || reducedMotion || current) return false;
    current = action;
    element.dataset.avatarAction = name;
    lastReaction = name;
    sinceReaction = 0;
    action.reset().setEffectiveWeight(1).play();
    action.crossFadeFrom(idle, FADE, false);
    return true;
  };

  const onFinished = (event: { action: AnimationAction }) => {
    if (!idle || event.action !== current) return;
    idle.enabled = true;
    idle.setEffectiveTimeScale(1).setEffectiveWeight(1);
    idle.crossFadeFrom(event.action, FADE, false);
    current = undefined;
    delete element.dataset.avatarAction;
    nextIdleVariety = MathUtils.randFloat(...IDLE_VARIETY_AFTER);
  };
  mixer.addEventListener("finished", onFinished);
  ctx.onDispose(() => mixer.removeEventListener("finished", onFinished));

  const randomReaction = () => {
    const options = CLICK_REACTIONS.filter(
      (name) => name !== lastReaction && actions.has(name),
    );
    return options[Math.floor(Math.random() * options.length)];
  };

  let greetIn = -1;
  try {
    if (!sessionStorage.getItem(GREETED_KEY)) greetIn = 0.8;
  } catch {
    greetIn = 0.8;
  }

  // Pointer-driven joints: the neck follows the pointer most, the waist a bit.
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
        base: object.quaternion.clone(),
        limit,
        current: { x: 0, y: 0 },
        target: { x: 0, y: 0 },
      });
  });
  let lookWeight = 1;
  const lookEuler = new Euler();
  const lookQuaternion = new Quaternion();

  // Hit-testing the body (skinned meshes follow the current pose).
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const meshes: Object3D[] = [];
  model.traverse((object) => object instanceof Mesh && meshes.push(object));
  const hitsAvatar = (clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(meshes, false).length > 0;
  };

  // Click (or tap, but not drag) on the body → a reaction.
  let down: { x: number; y: number; time: number } | undefined;
  const onPointerDown = (event: PointerEvent) => {
    down = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    const quick = event.timeStamp - down.time < 400;
    down = undefined;
    if (moved < 8 && quick && hitsAvatar(event.clientX, event.clientY)) {
      const name = randomReaction();
      if (name) react(name);
    }
  };
  // Hover: pointer cursor over the body (checked at most every 100 ms).
  let lastHoverCheck = 0;
  const onHover = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || reducedMotion) return;
    if (event.timeStamp - lastHoverCheck < 100) return;
    lastHoverCheck = event.timeStamp;
    element.style.cursor = hitsAvatar(event.clientX, event.clientY)
      ? "pointer"
      : "";
  };
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointermove", onHover);
  ctx.onDispose(() => {
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointermove", onHover);
  });

  // Elsewhere on the page, `data-avatar-cue="<clip>"` plays a clip on hover
  // or keyboard focus (e.g. pointing at a call to action).
  const onCue = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const cue = target.closest<HTMLElement>("[data-avatar-cue]");
    const from = (event as PointerEvent | FocusEvent).relatedTarget;
    if (!cue || (from instanceof Node && cue.contains(from))) return;
    react(cue.dataset.avatarCue ?? "");
  };
  document.addEventListener("pointerover", onCue);
  document.addEventListener("focusin", onCue);
  ctx.onDispose(() => {
    document.removeEventListener("pointerover", onCue);
    document.removeEventListener("focusin", onCue);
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
  // A 10% shadow disappears on the dark page.
  watchTheme(ctx, (dark) => {
    (floor.material as ShadowMaterial).opacity = dark ? 0.28 : 0.1;
  });

  // Scroll: 0 while the view is in place, 1 once it has scrolled up by
  // most of its height.
  let scroll = 0;
  let scrolledAway = false;
  let sinceWelcome = WELCOME_BACK_COOLDOWN;
  const scrollTarget = () => {
    const rect = element.getBoundingClientRect();
    return clamp((100 - rect.top) / (rect.height * 0.8), 0, 1);
  };
  // Tracked from scroll events: frames stop while the view is off screen,
  // so the update loop can miss the visitor leaving.
  const onScroll = () => {
    if (scrollTarget() > 0.7) scrolledAway = true;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  ctx.onDispose(() => window.removeEventListener("scroll", onScroll));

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
      // Greeting and idle variety.
      if (!reducedMotion) {
        if (greetIn >= 0 && (greetIn -= dt) < 0 && react("wave")) {
          try {
            sessionStorage.setItem(GREETED_KEY, "1");
          } catch {
            // Storage unavailable: the wave may repeat, which is fine.
          }
        }
        sinceReaction += dt;
        if (!current && sinceReaction > nextIdleVariety) react("look-around");

        // Scroll choreography: turn toward the content and look down at it.
        const target = scrollTarget();
        scroll = damp(scroll, target, 6, dt);
        rig.rotation.y = MathUtils.degToRad(-SCROLL_TURN * scroll);
        // Back at the top after scrolling well past: welcome back.
        sinceWelcome += dt;
        // No idle look-around while the visitor is reading further down.
        if (target > 0.3) sinceReaction = 0;
        if (
          scrolledAway &&
          target < 0.05 &&
          sinceWelcome > WELCOME_BACK_COOLDOWN &&
          react("wave")
        ) {
          scrolledAway = false;
          sinceWelcome = 0;
        }
      }

      // The mixer only writes values that changed since the last frame, so
      // undo last frame's look offset first, or it would pile up whenever
      // the pose holds still (reduced motion, a clamped last frame).
      for (const joint of joints) joint.bone.quaternion.copy(joint.base);
      mixer.update(reducedMotion ? 0 : dt);
      for (const joint of joints) joint.base.copy(joint.bone.quaternion);

      lookWeight = damp(
        lookWeight,
        current ? LOOK_WEIGHT_DURING_REACTION : 1,
        4,
        dt,
      );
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
        const lookDown =
          joint.bone.name === "mixamorigNeck" ? SCROLL_LOOK_DOWN * scroll : 0;
        lookEuler.set(
          MathUtils.degToRad(joint.current.y * lookWeight + lookDown),
          MathUtils.degToRad(joint.current.x * lookWeight),
          0,
        );
        joint.bone.quaternion.multiply(lookQuaternion.setFromEuler(lookEuler));
      }
      controls.update(dt);
    },
  };
}
