import { Stage } from "./core/Stage";
import type { SceneFactory } from "./core/types";

/**
 * Every scene a `<View3D scene="...">` can show. Each is a separate chunk,
 * downloaded only by pages that use it.
 */
const scenes: Record<string, () => Promise<SceneFactory>> = {
  avatar: () => import("./scenes/avatar").then((m) => m.default),
  nblocks: () =>
    import("./scenes/product").then(
      (m) => (ctx) =>
        m.createProductScene(ctx, {
          model: "nblocks",
          scale: 0.01,
          camera: [-2, 1, 4],
          action: "explode",
        }),
    ),
  northwhistle: () =>
    import("./scenes/product").then(
      (m) => (ctx) =>
        m.createProductScene(ctx, {
          model: "northwhistle",
          scale: 0.02,
          position: [0, -1, 0.5],
          camera: [-2, -1, 4],
          lights: { ambient: 0.4, main: 3.5 },
          action: "spin",
        }),
    ),
  agentdock: () =>
    Promise.all([import("./scenes/product"), import("./scenes/logos")]).then(
      ([product, logos]) =>
        (ctx) =>
          product.createProductScene(ctx, {
            model: logos.agentDockLogo,
            scale: 0.085,
            camera: [0, 0.4, 4],
            lights: { ambient: 0.35, main: 1.4 },
            action: "layers",
          }),
    ),
  themeforge: () =>
    Promise.all([import("./scenes/product"), import("./scenes/logos")]).then(
      ([product, logos]) =>
        (ctx) =>
          product.createProductScene(ctx, {
            model: logos.themeForgeLogo,
            scale: 0.013,
            camera: [0, 0.4, 4],
            lights: { ambient: 0.35, main: 1.4 },
            action: "layers",
          }),
    ),
};

let stage: Stage | null | undefined;

/** Starts every `[data-view3d]` placeholder on the page that isn't running yet. */
export const mountViews = () => {
  const elements = document.querySelectorAll<HTMLElement>(
    "[data-view3d]:not([data-view3d-state])",
  );
  if (elements.length === 0) return;

  if (stage === undefined) {
    const root =
      document.querySelector<HTMLElement>("[data-stage-root]") ?? document.body;
    stage = Stage.create(root);

    // Development helper for scripts/capture-posters.mjs.
    if (import.meta.env.DEV && stage) {
      const current = stage;
      Object.assign(window, {
        __captureView: (selector: string, width: number, height: number) => {
          const element = document.querySelector<HTMLElement>(selector);
          return element
            ? current.capture(element, width, height, { resume: false })
            : null;
        },
      });
    }
  }

  for (const element of elements) {
    const name = element.dataset.view3d ?? "";
    const load = scenes[name];
    if (!stage || !load) {
      if (!load) console.warn(`[stage] Unknown 3D scene "${name}".`);
      element.dataset.view3dState = stage ? "error" : "unsupported";
      continue;
    }
    stage.add(element, async (ctx) => (await load())(ctx));
  }
};
