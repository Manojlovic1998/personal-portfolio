import gsap from "gsap";
import {
  Box3,
  BufferGeometry,
  Group,
  Mesh,
  Vector3,
  type Object3D,
} from "three";

/**
 * Splits a mesh into its connected parts (each block or letter of a logo),
 * so they can be animated separately. Vertices at the same position count
 * as connected, because exporters duplicate them along hard edges.
 */
const splitIntoParts = (mesh: Mesh): BufferGeometry[] => {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index =
    geometry.getIndex()?.array ??
    Array.from({ length: position.count }, (_, i) => i);

  const parent = new Int32Array(position.count).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const byPosition = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(3)},${position.getY(i).toFixed(3)},${position.getZ(i).toFixed(3)}`;
    const first = byPosition.get(key);
    if (first === undefined) byPosition.set(key, i);
    else union(i, first);
  }
  for (let t = 0; t < index.length; t += 3) {
    union(index[t], index[t + 1]);
    union(index[t], index[t + 2]);
  }

  const triangles = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const root = find(index[t]);
    let list = triangles.get(root);
    if (!list) triangles.set(root, (list = []));
    list.push(index[t], index[t + 1], index[t + 2]);
  }

  // Each part shares the vertex buffers and only gets its own index.
  return [...triangles.values()].map((list) => {
    const part = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes))
      part.setAttribute(name, attribute);
    part.setIndex(list);
    return part;
  });
};

/**
 * Replaces `mesh` with one group per connected part and returns a function
 * that blows the parts apart along the direction from the model's centre
 * and puts them back together. Calls during an explosion are ignored.
 */
export const makeExplodable = (mesh: Mesh) => {
  const geometries = splitIntoParts(mesh);
  const bounds = new Box3().setFromBufferAttribute(
    mesh.geometry.getAttribute("position") as never,
  );
  const center = bounds.getCenter(new Vector3());
  const extent = bounds.getSize(new Vector3());
  const size = extent.length();
  const depthAxis = [extent.x, extent.y, extent.z].indexOf(
    Math.min(extent.x, extent.y, extent.z),
  );

  const holder = new Group();
  holder.name = `${mesh.name}-parts`;
  holder.position.copy(mesh.position);
  holder.quaternion.copy(mesh.quaternion);
  holder.scale.copy(mesh.scale);

  const parts = geometries.map((geometry) => {
    geometry.computeBoundingBox();
    const partCenter = geometry.boundingBox!.getCenter(new Vector3());
    // Pivot each part around its own centre so it tumbles in place.
    const pivot = new Group();
    pivot.position.copy(partCenter);
    const part = new Mesh(geometry, mesh.material);
    part.position.copy(partCenter).negate();
    pivot.add(part);
    holder.add(pivot);

    // Spread in the logo's plane, plus a random push to either side of
    // its thinnest axis (its depth) so parts pass in front of each other.
    const direction = partCenter.clone().sub(center);
    direction.setComponent(depthAxis, 0);
    if (direction.lengthSq() < 1e-6)
      direction.set(1, 1, 1).setComponent(depthAxis, 0);
    direction.normalize();
    direction.setComponent(depthAxis, gsap.utils.random(-0.5, 0.5));
    return { pivot, home: partCenter, direction };
  });

  const parent = mesh.parent as Object3D;
  parent.add(holder);
  parent.remove(mesh);

  let timeline: gsap.core.Timeline | undefined;
  const explode = () => {
    if (timeline?.isActive()) return false;
    timeline = gsap.timeline();
    for (const { pivot, home, direction } of parts) {
      const distance = size * gsap.utils.random(0.1, 0.2);
      const out = home.clone().addScaledVector(direction, distance);
      timeline
        .to(
          pivot.position,
          { x: out.x, y: out.y, z: out.z, duration: 0.55, ease: "power3.out" },
          0,
        )
        .to(
          pivot.rotation,
          {
            x: gsap.utils.random(-1.2, 1.2),
            y: gsap.utils.random(-1.2, 1.2),
            z: gsap.utils.random(-0.8, 0.8),
            duration: 0.55,
            ease: "power3.out",
          },
          0,
        )
        .to(
          pivot.position,
          {
            x: home.x,
            y: home.y,
            z: home.z,
            duration: 0.9,
            ease: "back.inOut(1.4)",
          },
          0.85,
        )
        .to(
          pivot.rotation,
          { x: 0, y: 0, z: 0, duration: 0.9, ease: "back.inOut(1.4)" },
          0.85,
        );
    }
    return true;
  };

  const dispose = () => {
    timeline?.kill();
    for (const { pivot } of parts)
      (pivot.children[0] as Mesh).geometry.dispose();
  };

  return { object: holder, partCount: parts.length, explode, dispose };
};
