import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import setupModel from "./setupModel";
import type { AnimationClip, Object3D, Object3DEventMap } from "three";

type ObjectSource = { url?: string; path?: string };

type ModelData = Promise<
  | (
      | {
          model: Object3D<Object3DEventMap>;
          tick: (delta: number) => void;
        }
      | {
          model: Object3D<Object3DEventMap>;
          tick?: undefined;
        }
    )[]
  | undefined
>;

// Loaders are created once and shared by every scene on the page.
// The Draco decoder is self-hosted (copied from three/examples/jsm/libs/draco/gltf)
// so models don't depend on a third-party CDN.
let gltfLoader: GLTFLoader | undefined;

const getLoader = () => {
  if (!gltfLoader) {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}decoders/draco/`);
    dracoLoader.setDecoderConfig({ type: "wasm" });

    gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
  }
  return gltfLoader;
};

const loadGLTFObject = async (
  objectSource: ObjectSource[],
  clipMap?: (animation: AnimationClip) => void,
): ModelData => {
  const loader = getLoader();

  // Create array of promisss to load one or more objects
  const promises: Promise<GLTF>[] = [];
  objectSource.map((object) => {
    if (object.url) {
      promises.push(loader.loadAsync(object.url));
    } else if (object.path) {
      promises.push(loader.loadAsync(object.path));
    }
  });
  // Load one or more object data
  const objectsData = await Promise.all<Promise<GLTF>>(promises);

  // Set up model
  if (objectsData.length !== 0) {
    const loadedObjects = objectsData.map((modelData) => {
      return setupModel(modelData, clipMap);
    });

    return loadedObjects;
  }
};

export default loadGLTFObject;
