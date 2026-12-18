import gsap from "gsap";
import {
  Box3,
  Group,
  MathUtils,
  type Object3D,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { loadGLTF, modelUrl } from "../core/assets";
import { clamp, damp } from "../core/math";
import type { SceneContext, SceneInstance } from "../core/types";
import { makeExplodable } from "./explode";
import { addLights, onBreakpoint, setTouchScroll } from "./shared";

/**
 * What a click (or Enter/Space) on the model does:
 * - `explode`: the model's parts fly apart and snap back together.
 * - `spin`: a full turn with a little hop; a screen named "Screen" lights up.
 * - `layers`: parts tagged with `userData.layer` lift off in steps, then
 *   settle back while the model turns once.
 */
export type ProductAction = "explode" | "spin" | "layers";

export interface ProductOptions {
  /** A model in public/models/, or a function that builds one. */
  model: string | ((ctx: SceneContext) => Object3D);
  scale: number;
  position?: [number, number, number];
  camera: [number, number, number];
  lights?: { ambient: number; main: number };
  action?: ProductAction;
}

/** Idle turn speed, in radians per second (one turn every 30 s). */
const AUTO_SPIN = (Math.PI * 2) / 30;
/** How far a vertical drag can tip the model, in radians. */
const MAX_PITCH = MathUtils.degToRad(35);
/** How far the model leans toward the cursor, in radians. */
const HOVER_TILT = MathUtils.degToRad(10);
/** A press that moves less than this (px) and is shorter than CLICK_MS is a click. */
const CLICK_DISTANCE = 8;
const CLICK_MS = 400;
/** Fastest fling, in radians per second. */
const MAX_FLING = 12;

/**
 * A slowly turning product model. Drag to spin it (it keeps turning with
 * inertia, then eases back into the idle spin and level angle), hover to
 * make it lean toward the cursor, and click or press Enter for its action.
 */
export const createProductScene = async (
  ctx: SceneContext,
  options: ProductOptions,
): Promise<SceneInstance> => {
  const { scene, camera, element, reducedMotion } = ctx;

  camera.position.set(...options.camera);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  addLights(ctx, options.lights);

  const model =
    typeof options.model === "string"
      ? (await loadGLTF(modelUrl(options.model))).scene.children[0]
      : options.model(ctx);
  model.scale.setScalar(options.scale);
  if (options.position) model.position.set(...options.position);

  // pivot: drag spin + hover lean (around the scene origin, as the old
  // orbit controls did) → flourish: one-off action animations → model.
  const pivot = new Group();
  const flourish = new Group();
  flourish.add(model);
  pivot.add(flourish);
  scene.add(pivot);

  // Tipping and leaning happen around the camera's own axes, so they look
  // the same from any camera position.
  const cameraRight = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const cameraUp = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const worldUp = new Vector3(0, 1, 0);

  // --- Action -------------------------------------------------------------
  let runAction = () => false;
  if (options.action === "explode") {
    const mesh = model instanceof Mesh ? model : undefined;
    if (mesh) {
      const explodable = makeExplodable(mesh);
      ctx.onDispose(explodable.dispose);
      runAction = explodable.explode;
    }
  } else if (options.action === "spin") {
    let screen: MeshStandardMaterial | undefined;
    model.traverse((object) => {
      if (
        object instanceof Mesh &&
        object.name.startsWith("Screen") &&
        object.material instanceof MeshStandardMaterial
      ) {
        screen = object.material;
        screen.emissive.set(0xffffff);
        screen.emissiveMap = screen.map;
        screen.emissiveIntensity = 0;
        screen.needsUpdate = true;
      }
    });
    let timeline: gsap.core.Timeline | undefined;
    runAction = () => {
      if (timeline?.isActive()) return false;
      flourish.rotation.y = 0;
      timeline = gsap
        .timeline()
        .to(flourish.rotation, {
          y: Math.PI * 2,
          duration: 1.2,
          ease: "power3.inOut",
        })
        .to(
          flourish.position,
          {
            y: 0.35,
            duration: 0.6,
            ease: "power2.out",
            yoyo: true,
            repeat: 1,
          },
          0,
        );
      if (screen)
        timeline.to(
          screen,
          {
            emissiveIntensity: 0.6,
            duration: 0.3,
            ease: "power2.out",
            yoyo: true,
            repeat: 1,
            repeatDelay: 0.6,
          },
          0.3,
        );
      return true;
    };
    ctx.onDispose(() => timeline?.kill());
  } else if (options.action === "layers") {
    // Lift distance per layer, in the model's own units.
    const box = new Box3().setFromObject(model);
    const lift = box.getSize(new Vector3()).x / model.scale.x / 7;
    const layers: Object3D[] = [];
    model.traverse((object) => {
      if (object.userData.layer) layers.push(object);
    });
    let timeline: gsap.core.Timeline | undefined;
    runAction = () => {
      if (timeline?.isActive()) return false;
      flourish.rotation.y = 0;
      timeline = gsap
        .timeline()
        .to(
          flourish.rotation,
          { y: Math.PI * 2, duration: 1.6, ease: "power3.inOut" },
          0,
        );
      for (const layer of layers) {
        const rest = layer.position.z;
        timeline
          .to(
            layer.position,
            {
              z: rest + layer.userData.layer * lift,
              duration: 0.45,
              ease: "power3.out",
            },
            0,
          )
          .to(
            layer.position,
            { z: rest, duration: 0.7, ease: "back.inOut(2)" },
            1.1,
          );
      }
      return true;
    };
    ctx.onDispose(() => timeline?.kill());
  }
  // Under reduced motion the actions (pure motion) are left out.
  const act = () => !reducedMotion && runAction();

  // --- Hit test -----------------------------------------------------------
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const hitsModel = (clientX: number, clientY: number) => {
    const rect = element.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(pivot, true).length > 0;
  };

  // --- Pointer input ------------------------------------------------------
  let yaw = 0;
  let pitch = 0;
  let yawVelocity = reducedMotion ? 0 : AUTO_SPIN;
  let dragging = false;
  let lean = { x: 0, y: 0 };
  let leanTarget = { x: 0, y: 0 };
  let down: { x: number; y: number; time: number } | undefined;
  let last = { x: 0, y: 0, time: 0 };

  const setCursor = (value: string) => (element.style.cursor = value);
  setCursor("grab");

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    dragging = true;
    down = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    last = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    yawVelocity = 0;
    element.setPointerCapture(event.pointerId);
    setCursor("grabbing");
  };

  const onPointerMove = (event: PointerEvent) => {
    const rect = element.getBoundingClientRect();
    if (event.pointerType === "mouse") {
      // -1…1 from the view's centre.
      leanTarget = {
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: ((event.clientY - rect.top) / rect.height) * 2 - 1,
      };
    }
    if (!dragging) return;
    // A full-height drag turns the model once, like the orbit controls did.
    const radiansPerPixel = (Math.PI * 2) / rect.height;
    // clientX deltas rather than movementX, which some touch browsers leave at 0.
    yaw += (event.clientX - last.x) * radiansPerPixel;
    pitch = clamp(
      pitch + (event.clientY - last.y) * radiansPerPixel,
      -MAX_PITCH,
      MAX_PITCH,
    );
    const elapsed = (event.timeStamp - last.time) / 1000;
    if (elapsed > 0) {
      const velocity = ((event.clientX - last.x) * radiansPerPixel) / elapsed;
      // Smoothed, so one jittery event doesn't decide the fling.
      yawVelocity = MathUtils.lerp(yawVelocity, velocity, 0.6);
    }
    last = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    setCursor("grab");
    // A pause before letting go means no fling.
    if (event.timeStamp - last.time > 80) yawVelocity = 0;
    yawVelocity = reducedMotion ? 0 : clamp(yawVelocity, -MAX_FLING, MAX_FLING);
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    const quick = event.timeStamp - down.time < CLICK_MS;
    down = undefined;
    if (
      moved < CLICK_DISTANCE &&
      quick &&
      hitsModel(event.clientX, event.clientY)
    )
      act();
  };

  // The browser took the gesture over (a vertical swipe scrolling the page).
  const onPointerCancel = () => {
    dragging = false;
    down = undefined;
    setCursor("grab");
  };

  const onPointerLeave = () => (leanTarget = { x: 0, y: 0 });

  // Keyboard: arrows turn and tip the model, Enter/Space run its action.
  const onKeyDown = (event: KeyboardEvent) => {
    const step = MathUtils.degToRad(15);
    switch (event.key) {
      case "ArrowLeft":
        yaw -= step;
        break;
      case "ArrowRight":
        yaw += step;
        break;
      case "ArrowUp":
        pitch = clamp(pitch - step, -MAX_PITCH, MAX_PITCH);
        break;
      case "ArrowDown":
        pitch = clamp(pitch + step, -MAX_PITCH, MAX_PITCH);
        break;
      case "Enter":
      case " ":
        act();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  element.tabIndex = 0;
  element.addEventListener("pointerdown", onPointerDown);
  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerup", onPointerUp);
  element.addEventListener("pointercancel", onPointerCancel);
  element.addEventListener("pointerleave", onPointerLeave);
  element.addEventListener("keydown", onKeyDown);
  ctx.onDispose(() => {
    element.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("pointermove", onPointerMove);
    element.removeEventListener("pointerup", onPointerUp);
    element.removeEventListener("pointercancel", onPointerCancel);
    element.removeEventListener("pointerleave", onPointerLeave);
    element.removeEventListener("keydown", onKeyDown);
    element.style.cursor = "";
  });

  onBreakpoint(
    ctx,
    () => setTouchScroll(element, true),
    () => setTouchScroll(element, false),
  );

  // --- Frame --------------------------------------------------------------
  const yawRotation = new Quaternion();
  const tipRotation = new Quaternion();
  const leanRotation = new Quaternion();
  const update = (dt: number) => {
    if (!dragging && !reducedMotion) {
      // Inertia: a fling slows down into the idle spin; pitch levels out.
      yawVelocity = damp(yawVelocity, AUTO_SPIN, 2.5, dt);
      yaw += yawVelocity * dt;
      pitch = damp(pitch, 0, 3, dt);
    }
    if (!reducedMotion) {
      lean = {
        x: damp(lean.x, leanTarget.x, 6, dt),
        y: damp(lean.y, leanTarget.y, 6, dt),
      };
    }

    yawRotation.setFromAxisAngle(worldUp, yaw);
    tipRotation.setFromAxisAngle(cameraRight, pitch + lean.y * HOVER_TILT);
    leanRotation.setFromAxisAngle(cameraUp, lean.x * HOVER_TILT);
    pivot.quaternion
      .copy(leanRotation)
      .multiply(tipRotation)
      .multiply(yawRotation);
  };
  update(0);

  return { update };
};
