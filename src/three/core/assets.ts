import type { GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let loaderPromise: Promise<GLTFLoader> | undefined;
const cache = new Map<string, Promise<GLTF>>();

/**
 * One GLTF loader shared by every view, with both decoders the models use:
 * - Draco (static product models). three's DRACOLoader points at its own
 *   WASM decoder, which Vite bundles with the site (no third-party CDN), and
 *   it is only downloaded when a Draco model loads.
 * - Meshopt (avatar). A small JS module bundled with the site.
 */
const getLoader = () => {
  loaderPromise ??= (async () => {
    const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] =
      await Promise.all([
        import("three/addons/loaders/GLTFLoader.js"),
        import("three/addons/loaders/DRACOLoader.js"),
        import("three/addons/libs/meshopt_decoder.module.js"),
      ]);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(new DRACOLoader());
    loader.setMeshoptDecoder(MeshoptDecoder);
    return loader;
  })();
  return loaderPromise;
};

export const modelUrl = (name: string) =>
  `${import.meta.env.BASE_URL}models/${name}.glb`;

/**
 * Loads a model once per page. The returned GLTF is shared, so a model meant
 * to appear in two views at once must be cloned (SkeletonUtils.clone for
 * skinned meshes).
 */
export const loadGLTF = (url: string) => {
  let promise = cache.get(url);
  if (!promise) {
    promise = getLoader().then((loader) => loader.loadAsync(url));
    // Don't cache failures, so a later view can retry.
    promise.catch(() => cache.delete(url));
    cache.set(url, promise);
  }
  return promise;
};
