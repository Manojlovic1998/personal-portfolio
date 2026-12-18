// Retargets the Mixamo FBX clips in models-src/clips/ onto the avatar and
// writes models-src/build/avatar.glb (then optimized by optimize-models.sh).
//
// The clips can't be copied over as-is:
// - the avatar went through Blender, which re-oriented some bones (Hips,
//   Spine, UpLegs) and rotated the armature;
// - the avatar is bound in an A-pose, the Mixamo skeleton in a T-pose.
// So each frame is retargeted in world space:
//
//   targetWorld(bone) = G · sourceWorld(bone) · sourceBind⁻¹ · G⁻¹ · A · targetBind
//
// G turns the source world into the target world (found from the two bind
// poses), the binds are each rig's bind-pose world rotations, and A swings
// the target bone so it points the same way as the source bone at rest
// (A-pose → T-pose) while keeping its twist.
// The Hips also get the clip's (scaled) translation so the body still bobs.

import { mkdirSync, readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { AnimationMixer, Matrix4, Quaternion, Vector3 } from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

/** Source file in models-src/clips/ → animation name used by the scene code. */
export const CLIPS = {
  "standing-waving-guesture": "wave",
  "head-nod-yes": "nod",
  "standing-thumbs-up": "thumbs-up",
  shrugging: "shrug",
  "looking-around": "look-around",
  pointing: "point",
};

const FPS = 30;
const SOURCE = "models-src/avatar.glb";
const OUTPUT = "models-src/build/avatar.glb";

// Silence FBXLoader's warnings about features we don't use.
const warn = console.warn;
console.warn = (...args) =>
  String(args[0]).startsWith("THREE.") ? undefined : warn(...args);

const io = new NodeIO();
const doc = await io.read(SOURCE);
const root = doc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const jointByName = new Map(
  joints.map((joint) => [toKey(joint.getName()), joint]),
);

/** Names as three.js sees them ("mixamorig:Hips" → "mixamorigHips"). */
function toKey(name) {
  return name.replace(/[:.\s]/g, "");
}

function matrixOf(node) {
  return new Matrix4().compose(
    new Vector3(...node.getTranslation()),
    new Quaternion(...node.getRotation()),
    new Vector3(...node.getScale()),
  );
}

function worldMatrixOf(node) {
  const matrix = matrixOf(node);
  for (
    let parent = node.getParentNode();
    parent;
    parent = parent.getParentNode()
  ) {
    matrix.premultiply(matrixOf(parent));
  }
  return matrix;
}

const decompose = (matrix) => {
  const position = new Vector3();
  const rotation = new Quaternion();
  matrix.decompose(position, rotation, new Vector3());
  return { position, rotation };
};

// --- Target bind pose (scene world space) ---------------------------------
// glTF joint matrices live in world space, and this file's inverse bind
// matrices already include the armature's transform (checked below).
const ibms = skin.getInverseBindMatrices().getArray();
const targetBind = new Map();
joints.forEach((joint, index) => {
  const ibm = new Matrix4().fromArray(ibms, index * 16);
  targetBind.set(toKey(joint.getName()), decompose(ibm.invert()));
});
const hipsNode = jointByName.get("mixamorigHips");
const hipsParentWorld = worldMatrixOf(hipsNode.getParentNode());
{
  const bindHips = targetBind.get("mixamorigHips").position;
  const nodeHips = decompose(worldMatrixOf(hipsNode)).position;
  if (bindHips.distanceTo(nodeHips) > 0.1) {
    throw new Error(
      `Bind pose and scene disagree on the Hips position (${bindHips.toArray()} vs ${nodeHips.toArray()}): check the inverse bind matrices' space.`,
    );
  }
}

/** Orthonormal frame from an "up" and a "left" direction. */
function frameFrom(bind, get) {
  const up = get("mixamorigHead").sub(get("mixamorigHips")).normalize();
  const left = get("mixamorigLeftArm").sub(get("mixamorigRightArm"));
  const forward = new Vector3().crossVectors(left, up).normalize();
  const side = new Vector3().crossVectors(up, forward).normalize();
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(side, up, forward),
  );
}

/** The joint a bone points at, used to line the two rest poses up. */
function directionChild(name) {
  const preferred = {
    mixamorigHips: "mixamorigSpine",
    mixamorigSpine2: "mixamorigNeck",
    mixamorigLeftHand: "mixamorigLeftHandMiddle1",
    mixamorigRightHand: "mixamorigRightHandMiddle1",
  }[name];
  if (preferred) return preferred;
  const child = jointByName
    .get(name)
    .listChildren()
    .find((node) => targetBind.has(toKey(node.getName())));
  return toKey(child.getName());
}

// --- Retarget one clip -----------------------------------------------------
function loadFBX(file) {
  const buffer = readFileSync(file);
  return new FBXLoader().parse(
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ),
    "",
  );
}

function retarget(file) {
  const group = loadFBX(file);
  const clip = group.animations[0];
  const bones = new Map();
  group.traverse((object) => object.isBone && bones.set(object.name, object));

  // Source bind pose = the skeleton's default pose, before the mixer runs.
  group.updateMatrixWorld(true);
  const sourceBind = new Map(
    [...bones].map(([name, bone]) => [name, decompose(bone.matrixWorld)]),
  );

  // G: source world → target world, from the body's up/left directions.
  const g = frameFrom(targetBind, (name) =>
    targetBind.get(name).position.clone(),
  ).multiply(
    frameFrom(sourceBind, (name) =>
      sourceBind.get(name).position.clone(),
    ).invert(),
  );
  const gInverse = g.clone().invert();
  const scale =
    targetBind
      .get("mixamorigHips")
      .position.distanceTo(targetBind.get("mixamorigHead").position) /
    sourceBind
      .get("mixamorigHips")
      .position.distanceTo(sourceBind.get("mixamorigHead").position);

  // Only bones the clip animates; leaf/end bones keep their pose.
  const animated = [
    ...new Set(
      clip.tracks
        .filter((track) => track.name.endsWith(".quaternion"))
        .map((track) => track.name.split(".")[0]),
    ),
  ].filter((name) => jointByName.has(name));

  // Per-bone constant: sourceBind⁻¹ · G⁻¹ · A · targetBind
  const offsets = new Map(
    animated.map((name) => {
      const child = directionChild(name);
      const sourceDirection = sourceBind
        .get(child)
        .position.clone()
        .sub(sourceBind.get(name).position)
        .applyQuaternion(g)
        .normalize();
      const targetDirection = targetBind
        .get(child)
        .position.clone()
        .sub(targetBind.get(name).position)
        .normalize();
      const swing = new Quaternion().setFromUnitVectors(
        targetDirection,
        sourceDirection,
      );
      return [
        name,
        sourceBind
          .get(name)
          .rotation.clone()
          .invert()
          .multiply(gInverse)
          .multiply(swing)
          .multiply(targetBind.get(name).rotation),
      ];
    }),
  );

  const mixer = new AnimationMixer(group);
  mixer.clipAction(clip).play();
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(frames);
  const rotations = new Map(
    animated.map((name) => [name, new Float32Array(frames * 4)]),
  );
  const hipsPositions = new Float32Array(frames * 3);
  const sourceHipsRest = sourceBind.get("mixamorigHips").position;
  const targetHipsRest = targetBind.get("mixamorigHips").position;
  const hipsParentWorldInverse = hipsParentWorld.clone().invert();
  const hipsParentRotation = decompose(hipsParentWorld).rotation;

  for (let frame = 0; frame < frames; frame++) {
    const time = Math.min(frame / FPS, clip.duration);
    times[frame] = time;
    mixer.setTime(time);
    group.updateMatrixWorld(true);

    const targetWorld = new Map();
    for (const name of animated) {
      const { rotation } = decompose(bones.get(name).matrixWorld);
      targetWorld.set(
        name,
        g.clone().multiply(rotation).multiply(offsets.get(name)),
      );
    }

    for (const name of animated) {
      const joint = jointByName.get(name);
      const parent = joint.getParentNode();
      const parentKey = toKey(parent.getName());
      // Parent world: animated parent, or (for the Hips) the static armature.
      const parentWorld = targetWorld.get(parentKey) ?? hipsParentRotation;
      const local = parentWorld
        .clone()
        .invert()
        .multiply(targetWorld.get(name));
      local.toArray(rotations.get(name), frame * 4);
    }

    // Hips translation: source offset from bind, scaled and rotated into place.
    const offset = decompose(bones.get("mixamorigHips").matrixWorld)
      .position.sub(sourceHipsRest)
      .multiplyScalar(scale)
      .applyQuaternion(g);
    targetHipsRest
      .clone()
      .add(offset)
      .applyMatrix4(hipsParentWorldInverse)
      .toArray(hipsPositions, frame * 3);
  }

  return { times, rotations, hipsPositions, duration: clip.duration };
}

// --- Write the animations into the avatar ----------------------------------
const buffer = root.listBuffers()[0];
const accessor = (array, type) =>
  doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);

// The original idle clip gets a stable name the scene code can look up.
for (const animation of root.listAnimations()) {
  if (Object.values(CLIPS).includes(animation.getName())) animation.dispose();
  else if (/mixamo/i.test(animation.getName())) animation.setName("idle");
}

for (const [file, name] of Object.entries(CLIPS)) {
  const { times, rotations, hipsPositions, duration } = retarget(
    `models-src/clips/${file}.fbx`,
  );
  const input = accessor(times, "SCALAR");
  const animation = doc.createAnimation(name);
  for (const [bone, values] of rotations) {
    const sampler = doc
      .createAnimationSampler()
      .setInput(input)
      .setOutput(accessor(values, "VEC4"))
      .setInterpolation("LINEAR");
    animation
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(jointByName.get(bone))
          .setTargetPath("rotation")
          .setSampler(sampler),
      );
  }
  const hipsSampler = doc
    .createAnimationSampler()
    .setInput(input)
    .setOutput(accessor(hipsPositions, "VEC3"))
    .setInterpolation("LINEAR");
  animation
    .addSampler(hipsSampler)
    .addChannel(
      doc
        .createAnimationChannel()
        .setTargetNode(hipsNode)
        .setTargetPath("translation")
        .setSampler(hipsSampler),
    );
  console.log(
    `${name.padEnd(12)} ${duration.toFixed(2)}s, ${rotations.size} bones`,
  );
}

mkdirSync("models-src/build", { recursive: true });
await io.write(OUTPUT, doc);
console.log(`Wrote ${OUTPUT}`);
