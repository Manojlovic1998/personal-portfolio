import gsap from "gsap";
import { AmbientLight, Color, DirectionalLight, Vector3 } from "three";
import type { SceneContext } from "../core/types";

export const MOBILE_QUERY = "(max-width: 768px)";

interface LightPreset {
  ambient: { color: string; intensity: number };
  main: { color: string; intensity: number };
  rim: { color: string; intensity: number };
}

/**
 * Lighting per site theme, as multipliers of a scene's own ambient/main
 * strengths. Dark mode cools the key light, tints the ambient violet and
 * adds a violet rim light from behind so models don't sink into the page.
 */
const THEME_LIGHTS: Record<"light" | "dark", LightPreset> = {
  light: {
    ambient: { color: "#ffffff", intensity: 1 },
    main: { color: "#fff8f0", intensity: 1 },
    rim: { color: "#8f57ff", intensity: 0 },
  },
  dark: {
    ambient: { color: "#d4c6ff", intensity: 0.9 },
    main: { color: "#f1f2ff", intensity: 1 },
    rim: { color: "#8f57ff", intensity: 1.4 },
  },
};

const isDark = () => document.documentElement.classList.contains("dark");

/**
 * Calls `onChange(dark)` now and whenever the site theme is toggled (the
 * `dark` class on <html>). The observer is removed when the view is disposed.
 */
export const watchTheme = (
  ctx: SceneContext,
  onChange: (dark: boolean, initial: boolean) => void,
) => {
  let dark = isDark();
  onChange(dark, true);
  const observer = new MutationObserver(() => {
    if (isDark() === dark) return;
    dark = !dark;
    onChange(dark, false);
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  ctx.onDispose(() => observer.disconnect());
};

/**
 * The site's standard lights: ambient + a key light from the upper right,
 * plus a rim light behind the model that only shows in dark mode. Colours
 * and strengths follow the theme, easing over when it is toggled.
 * Call after positioning the camera (the rim light is placed opposite it).
 */
export const addLights = (
  ctx: SceneContext,
  { ambient = 1, main = 2 }: { ambient?: number; main?: number } = {},
) => {
  const { scene, camera, reducedMotion } = ctx;
  const ambientLight = new AmbientLight(0xffffff, ambient);
  const mainLight = new DirectionalLight(0xffffff, main);
  mainLight.position.set(10, 10, 10);
  const rimLight = new DirectionalLight(0xffffff, 0);
  rimLight.position
    .copy(camera.position)
    .multiplyScalar(-4)
    .add(new Vector3(0, 6, 0));
  scene.add(ambientLight, mainLight, rimLight);

  const base = { ambient, main, rim: main };
  const lights = { ambient: ambientLight, main: mainLight, rim: rimLight };
  watchTheme(ctx, (dark, initial) => {
    const preset = THEME_LIGHTS[dark ? "dark" : "light"];
    const duration = initial || reducedMotion ? 0 : 0.8;
    for (const key of ["ambient", "main", "rim"] as const) {
      const light = lights[key];
      const target = new Color(preset[key].color);
      gsap.to(light, {
        intensity: base[key] * preset[key].intensity,
        duration,
        ease: "power2.out",
        overwrite: true,
      });
      gsap.to(light.color, {
        r: target.r,
        g: target.g,
        b: target.b,
        duration,
        ease: "power2.out",
        overwrite: true,
      });
    }
  });
  ctx.onDispose(() =>
    gsap.killTweensOf([
      ambientLight,
      mainLight,
      rimLight,
      ambientLight.color,
      mainLight.color,
      rimLight.color,
    ]),
  );

  return { ambientLight, mainLight, rimLight };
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
