import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";

/** Everything a scene needs to build itself inside one view of the shared stage. */
export interface SceneContext {
  /** The placeholder element the view is drawn into. Attach pointer input here. */
  element: HTMLElement;
  scene: Scene;
  camera: PerspectiveCamera;
  /** The shared renderer. Don't resize it or change its render target. */
  renderer: WebGLRenderer;
  /** True when the user asked the OS for reduced motion: keep the scene still. */
  reducedMotion: boolean;
  /** Register cleanup (listeners, controls) that runs when the view is removed. */
  onDispose: (cleanup: () => void) => void;
}

export interface SceneInstance {
  /** Called once per rendered frame while the view is on screen. `dt` is in seconds. */
  update?: (dt: number) => void;
}

export type SceneFactory = (ctx: SceneContext) => Promise<SceneInstance>;
