import { AmbientLight, DirectionalLight, type Scene } from "three";
import type { SceneContext } from "../core/types";

export const MOBILE_QUERY = "(max-width: 768px)";

/** The site's standard two-light setup. */
export const addLights = (scene: Scene, ambient = 1, main = 2) => {
  const ambientLight = new AmbientLight(0xffffff, ambient);
  const mainLight = new DirectionalLight(0xffffff, main);
  mainLight.position.set(10, 10, 10);
  scene.add(ambientLight, mainLight);
  return { ambientLight, mainLight };
};

/**
 * Runs `onMobile` / `onDesktop` now and whenever the breakpoint is crossed.
 * The listener is removed when the view is disposed.
 */
export const onBreakpoint = (
  ctx: SceneContext,
  onMobile: () => void,
  onDesktop: () => void,
) => {
  const query = window.matchMedia(MOBILE_QUERY);
  const apply = () => (query.matches ? onMobile() : onDesktop());
  query.addEventListener("change", apply);
  ctx.onDispose(() => query.removeEventListener("change", apply));
  apply();
};

/**
 * Drag gestures on a view would block page scrolling on touch screens, so on
 * small screens vertical swipes scroll the page and only horizontal drags
 * reach the 3D controls. Applied to this view's own element (the old code
 * changed the first canvas on the page, whichever view it belonged to).
 */
export const setTouchScroll = (element: HTMLElement, allowScroll: boolean) => {
  element.style.touchAction = allowScroll ? "pan-y" : "none";
};
