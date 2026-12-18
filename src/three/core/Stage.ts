import {
  CustomBlending,
  Mesh,
  type Material,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SrcAlphaFactor,
  type Texture,
  Timer,
  WebGLRenderer,
  ZeroFactor,
} from "three";
import { isSoftwareRenderer } from "./gpu";
import type { SceneFactory, SceneInstance } from "./types";

type ViewState = "idle" | "loading" | "ready" | "error";

interface View {
  element: HTMLElement;
  factory: SceneFactory;
  scene: Scene;
  camera: PerspectiveCamera;
  instance?: SceneInstance;
  state: ViewState;
  /** Within the preload margin of the viewport. */
  near: boolean;
  /** 0 → 1 fade-in progress once the scene is ready. */
  reveal: number;
  drawn: boolean;
  cleanups: (() => void)[];
}

const REVEAL_SECONDS = 0.4;
/** Views start loading and animating when within this margin of the viewport. */
const PRELOAD_MARGIN = "50% 0px 50% 0px";
/** If frames average slower than this for a couple of seconds, lower resolution. */
const SLOW_FRAME_SECONDS = 1 / 40;

const reducedMotionQuery = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)");

/** Highest pixel ratio worth rendering at; lower on weaker devices. */
const maxPixelRatio = () => {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowEnd =
    (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
};

/** Multiplies the pixels already in the current scissor box by `uOpacity`. */
const createFadeOverlay = () => {
  const material = new ShaderMaterial({
    uniforms: { uOpacity: { value: 1 } },
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader:
      "uniform float uOpacity; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uOpacity); }",
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: SrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: SrcAlphaFactor,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  return { scene, camera: new OrthographicCamera(), material };
};

const disposeObject = (root: Scene) => {
  root.traverse((object) => {
    const mesh = object as Mesh;
    mesh.geometry?.dispose();
    const materials: Material[] = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if ((value as Texture)?.isTexture) (value as Texture).dispose();
      }
      material.dispose();
    }
  });
};

/**
 * The single WebGL renderer for the whole page.
 *
 * Every 3D spot on the page is a placeholder element ("view"). The stage owns
 * one canvas that covers the viewport and, each frame, draws each visible
 * view's scene into its placeholder's rectangle using viewport + scissor.
 * One WebGL context, one loop, shared loaders and GPU resources.
 *
 * The canvas lives inside the page's root wrapper (`[data-stage-root]`), so
 * it stacks above the page background but below the nav and modals. It is
 * absolutely positioned and re-pinned to the viewport each frame, so between
 * frames it scrolls together with the page instead of lagging behind it.
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly root: HTMLElement;
  private readonly views: View[] = [];
  private readonly timer = new Timer();
  private readonly fade = createFadeOverlay();
  private readonly observer: IntersectionObserver;
  private readonly reducedMotion = reducedMotionQuery().matches;
  private running = false;
  private width = 0;
  private height = 0;
  private pixelRatio = maxPixelRatio();
  private slowFrameTime = 0;

  private constructor(root: HTMLElement) {
    this.root = root;
    // Throws when WebGL is unavailable; see Stage.create.
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    if (isSoftwareRenderer(this.renderer.getContext())) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      throw new Error("WebGL is rendered in software (no usable GPU).");
    }
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.canvas = this.renderer.domElement;
    this.canvas.classList.add("stage-canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    Object.assign(this.canvas.style, {
      position: "absolute",
      top: "0",
      left: "0",
      zIndex: "1",
      pointerEvents: "none",
      willChange: "transform",
    });
    this.root.appendChild(this.canvas);

    this.timer.connect(document);
    this.observer = new IntersectionObserver(this.onIntersect, {
      rootMargin: PRELOAD_MARGIN,
    });
  }

  /** Returns null when WebGL can't be used; callers should keep their fallback. */
  static create(root: HTMLElement): Stage | null {
    try {
      return new Stage(root);
    } catch (error) {
      console.warn("[stage] No usable WebGL, showing posters instead.", error);
      return null;
    }
  }

  add(element: HTMLElement, factory: SceneFactory) {
    const view: View = {
      element,
      factory,
      scene: new Scene(),
      camera: new PerspectiveCamera(50, 1, 0.1, 1000),
      state: "idle",
      near: false,
      reveal: 0,
      drawn: false,
      cleanups: [],
    };
    element.dataset.view3dState = "idle";
    this.views.push(view);
    this.observer.observe(element);
  }

  /**
   * Renders one view alone at a fixed size and returns it as a PNG data URL
   * (used to make posters). With `resume: false` the stage stays paused.
   */
  capture(
    element: HTMLElement,
    width: number,
    height: number,
    { resume = true } = {},
  ) {
    const view = this.views.find((v) => v.element === element);
    if (!view || view.state !== "ready") return null;

    const { renderer } = this;
    renderer.setAnimationLoop(null);
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.clear();
    view.camera.aspect = width / height;
    view.camera.updateProjectionMatrix();
    renderer.render(view.scene, view.camera);
    const url = this.canvas.toDataURL("image/png");

    // Force a resize on the next frame and resume.
    this.width = this.height = 0;
    renderer.setPixelRatio(this.pixelRatio);
    this.running = false;
    if (resume) this.updateRunning();
    return url;
  }

  destroy() {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    for (const view of this.views) this.disposeView(view);
    this.views.length = 0;
    this.fade.material.dispose();
    this.timer.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  private disposeView(view: View) {
    for (const cleanup of view.cleanups) cleanup();
    disposeObject(view.scene);
  }

  private onIntersect = (entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) {
      const view = this.views.find((v) => v.element === entry.target);
      if (!view) continue;
      view.near = entry.isIntersecting;
      if (view.near && view.state === "idle") void this.load(view);
    }
    this.updateRunning();
  };

  private async load(view: View) {
    view.state = "loading";
    view.element.dataset.view3dState = "loading";
    try {
      view.instance = await view.factory({
        element: view.element,
        scene: view.scene,
        camera: view.camera,
        renderer: this.renderer,
        reducedMotion: this.reducedMotion,
        onDispose: (cleanup) => view.cleanups.push(cleanup),
      });
      view.state = "ready";
    } catch (error) {
      console.error("[stage] Could not create 3D view:", error);
      view.state = "error";
      view.element.dataset.view3dState = "error";
    }
    this.updateRunning();
  }

  /** Only run the loop while a ready view is near the viewport. */
  private updateRunning() {
    const shouldRun = this.views.some((v) => v.near && v.state === "ready");
    if (shouldRun === this.running) return;
    this.running = shouldRun;
    if (shouldRun) {
      this.timer.reset();
      this.renderer.setAnimationLoop(this.frame);
    } else {
      this.renderer.setAnimationLoop(null);
      this.renderer.setScissorTest(false);
      this.renderer.clear();
    }
  }

  /** Keep the canvas the size of the viewport and pinned to it. */
  private syncCanvas() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.renderer.setSize(width, height);
    }
    const rootRect = this.root.getBoundingClientRect();
    this.canvas.style.transform = `translate3d(${-rootRect.left}px, ${-rootRect.top}px, 0)`;
  }

  /** Lower the resolution when frames are consistently slow. */
  private adaptQuality(dt: number) {
    this.slowFrameTime = dt > SLOW_FRAME_SECONDS ? this.slowFrameTime + dt : 0;
    if (this.slowFrameTime > 2 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slowFrameTime = 0;
    }
  }

  /** Product of the CSS opacity of the element and its ancestors (the page's reveal animations). */
  private cssOpacity(element: HTMLElement) {
    let opacity = 1;
    for (
      let node: HTMLElement | null = element;
      node && node !== this.root;
      node = node.parentElement
    ) {
      opacity *= parseFloat(getComputedStyle(node).opacity);
      if (opacity <= 0) return 0;
    }
    return opacity;
  }

  private frame = (timestamp: number) => {
    this.timer.update(timestamp);
    // Clamp so a long pause doesn't make animations jump.
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    const { renderer } = this;

    this.syncCanvas();
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);

    let drewSomething = false;
    for (const view of this.views) {
      if (!view.near || view.state !== "ready") continue;

      const rect = view.element.getBoundingClientRect();
      const onScreen =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < this.height &&
        rect.right > 0 &&
        rect.left < this.width;
      if (!onScreen) continue;

      view.instance?.update?.(dt);

      view.reveal = this.reducedMotion
        ? 1
        : Math.min(1, view.reveal + dt / REVEAL_SECONDS);
      const opacity =
        this.cssOpacity(view.element) * (1 - (1 - view.reveal) ** 3);
      if (opacity <= 0.001) continue;

      const aspect = rect.width / rect.height;
      if (Math.abs(view.camera.aspect - aspect) > 1e-4) {
        view.camera.aspect = aspect;
        view.camera.updateProjectionMatrix();
      }

      const bottom = this.height - rect.bottom;
      renderer.setViewport(rect.left, bottom, rect.width, rect.height);
      renderer.setScissor(rect.left, bottom, rect.width, rect.height);
      renderer.clear(false, true, false);
      renderer.render(view.scene, view.camera);

      if (opacity < 0.999) {
        this.fade.material.uniforms.uOpacity.value = opacity;
        renderer.render(this.fade.scene, this.fade.camera);
      }

      if (!view.drawn) {
        view.drawn = true;
        // Lets CSS fade the poster out as the live scene fades in.
        view.element.dataset.view3dState = "ready";
      }
      drewSomething = true;
    }

    if (drewSomething) this.adaptQuality(dt);
  };
}
