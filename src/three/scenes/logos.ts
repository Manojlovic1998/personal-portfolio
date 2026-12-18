import {
  BufferAttribute,
  Color,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  Path,
  PMREMGenerator,
  Shape,
  type Texture,
  type WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { SceneContext } from "../core/types";

/**
 * Project logos built from their 2D artwork rather than loaded as models:
 * the shapes are extruded, bevelled and given a glossy clear-coat finish
 * that reflects a soft studio environment. Every part that should lift off
 * during the "layers" action carries `userData.layer` (1 = first above the
 * plate). Coordinates follow the source artwork's own units, y up.
 */

// --- Shared ----------------------------------------------------------------

let environment: Texture | undefined;
/**
 * A blurred studio room for reflections, made once per page (every view
 * shares one renderer). Without it the clear coat has nothing to reflect
 * and the logos look flat.
 */
const studioEnvironment = (renderer: WebGLRenderer) => {
  if (!environment) {
    const generator = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment = generator.fromScene(room, 0.04).texture;
    room.dispose();
    generator.dispose();
  }
  return environment;
};

const useStudio = (ctx: SceneContext, intensity: number) => {
  ctx.scene.environment = studioEnvironment(ctx.renderer);
  ctx.scene.environmentIntensity = intensity;
};

const gloss = (options: { color?: string; vertexColors?: boolean }) =>
  new MeshPhysicalMaterial({
    color: options.color ?? "#ffffff",
    vertexColors: options.vertexColors ?? false,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });

/** A rounded rectangle centred on (x, y); a radius of 0 gives sharp corners. */
const roundedRect = <T extends Path>(
  path: T,
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  radius: number,
): T => {
  const left = x - halfWidth;
  const right = x + halfWidth;
  const bottom = y - halfHeight;
  const top = y + halfHeight;
  const r = Math.min(radius, halfWidth, halfHeight);
  path.moveTo(left + r, bottom);
  path.lineTo(right - r, bottom);
  if (r > 0) path.absarc(right - r, bottom + r, r, -Math.PI / 2, 0, false);
  path.lineTo(right, top - r);
  if (r > 0) path.absarc(right - r, top - r, r, 0, Math.PI / 2, false);
  path.lineTo(left + r, top);
  if (r > 0) path.absarc(left + r, top - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(left, bottom + r);
  if (r > 0)
    path.absarc(left + r, bottom + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
};

/** A rounded-rectangle outline: an outer shape with an inner hole. */
const outline = (
  x: number,
  y: number,
  half: number,
  stroke: number,
  outerRadius: number,
  innerRadius: number,
) => {
  const shape = roundedRect(new Shape(), x, y, half, half, outerRadius);
  shape.holes.push(
    roundedRect(new Path(), x, y, half - stroke, half - stroke, innerRadius),
  );
  return shape;
};

/**
 * Extrudes shapes into a slab whose front face (bevel included) is at
 * z = `front`, `depth` thick overall.
 */
const slab = (
  shapes: Shape | Shape[],
  depth: number,
  bevel: number,
  front: number,
) => {
  const core = Math.max(depth - bevel * 2, 0.001);
  const geometry = new ExtrudeGeometry(shapes, {
    depth: core,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 5,
    curveSegments: 24,
  });
  geometry.translate(0, 0, front - bevel - core);
  return geometry;
};

/** Colours a geometry with a vertical gradient (top → bottom over ±half). */
const verticalGradient = (
  geometry: ExtrudeGeometry,
  top: string,
  bottom: string,
  half: number,
) => {
  const from = new Color(bottom);
  const to = new Color(top);
  const color = new Color();
  const positions = geometry.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const t = Math.min(Math.max((positions.getY(i) / half + 1) / 2, 0), 1);
    color.lerpColors(from, to, t).toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
};

/**
 * Adds a mark to both faces of a plate. The back copy is turned half a turn
 * so it reads the right way round from behind, like the two sides of a coin.
 */
const onBothFaces = (group: Group, build: () => Mesh) => {
  const front = build();
  const back = build();
  back.rotation.y = Math.PI;
  back.userData.layer = -front.userData.layer;
  group.add(front, back);
};

/**
 * Finishes a logo: turned a little so its depth shows at rest, and its
 * geometry and materials released with the view.
 */
const finish = (ctx: SceneContext, group: Group) => {
  group.rotation.set(0.12, -0.45, 0);
  ctx.onDispose(() =>
    group.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      (object.material as MeshPhysicalMaterial).dispose();
    }),
  );
  return group;
};

// --- AgentDock ---------------------------------------------------------------

/**
 * AgentDock's app icon: two squares joined by an elbow connector, in white
 * on an ember plate. Drawn on its 24-unit grid with (12, 12) at the centre;
 * the plate is 28 units across (the icon's 8% inset and 22% corner radius).
 */
export const agentDockLogo = (ctx: SceneContext) => {
  useStudio(ctx, 0.55);
  const group = new Group();

  const PLATE_HALF = 14;
  const PLATE_DEPTH = 4;
  const BEVEL = 1.1;
  const plateGeometry = slab(
    roundedRect(new Shape(), 0, 0, PLATE_HALF, PLATE_HALF, 7.33),
    PLATE_DEPTH,
    BEVEL,
    PLATE_DEPTH / 2,
  );
  verticalGradient(plateGeometry, "#f58c62", "#e0623a", PLATE_HALF);
  group.add(new Mesh(plateGeometry, gloss({ vertexColors: true })));

  // Grid point → artwork coordinates (centred, y up).
  const at = (x: number, y: number) => [x - 12, 12 - y] as const;
  const HALF_STROKE = 1.2;
  const square = (x: number, y: number) => {
    const [cx, cy] = at(x + 2.5, y + 2.5);
    // Strokes have rounded outer corners and sharp inner ones.
    return outline(cx, cy, 2.5 + HALF_STROKE, HALF_STROKE * 2, HALF_STROKE, 0);
  };
  // The connector: across from the first square, round a quarter circle and
  // down into the second. Its ends stop at the squares' outer edges.
  const connector = new Shape();
  const [cx, cy] = at(13, 10);
  const start = 10 + HALF_STROKE;
  const end = 15 - HALF_STROKE;
  connector.moveTo(...at(start, 6.5 - HALF_STROKE));
  connector.lineTo(...at(13, 6.5 - HALF_STROKE));
  connector.absarc(cx, cy, 3.5 + HALF_STROKE, Math.PI / 2, 0, true);
  connector.lineTo(...at(16.5 + HALF_STROKE, end));
  connector.lineTo(...at(16.5 - HALF_STROKE, end));
  connector.lineTo(...at(16.5 - HALF_STROKE, 10));
  connector.absarc(cx, cy, 3.5 - HALF_STROKE, 0, Math.PI / 2, false);
  connector.lineTo(...at(start, 6.5 + HALF_STROKE));

  const markShapes = [square(5, 4), square(14, 15), connector];
  const MARK_DEPTH = 1.6;
  onBothFaces(group, () => {
    const mark = new Mesh(
      slab(markShapes, MARK_DEPTH + 0.4, 0.45, PLATE_DEPTH / 2 + MARK_DEPTH),
      gloss({ color: "#ffffff" }),
    );
    mark.userData.layer = 1;
    return mark;
  });

  return finish(ctx, group);
};

// --- ThemeForge --------------------------------------------------------------

/**
 * ThemeForge's mark: a white rounded-square outline over a lavender square,
 * offset down and to the right, on an indigo plate. Measured from the README
 * banner in its pixels; the plate is 184 across.
 */
export const themeForgeLogo = (ctx: SceneContext) => {
  useStudio(ctx, 0.55);
  const group = new Group();

  const PLATE_HALF = 92;
  const PLATE_DEPTH = 26;
  const plate = new Mesh(
    slab(
      roundedRect(new Shape(), 0, 0, PLATE_HALF, PLATE_HALF, 40),
      PLATE_DEPTH,
      7,
      PLATE_DEPTH / 2,
    ),
    gloss({ color: "#4338ca" }),
  );
  group.add(plate);

  const HALF = 42;
  const STEP = 9; // each layer stands this far above the one below
  onBothFaces(group, () => {
    const back = new Mesh(
      slab(
        roundedRect(new Shape(), 6, -6, HALF, HALF, 20),
        STEP + 2,
        2.5,
        PLATE_DEPTH / 2 + STEP,
      ),
      gloss({ color: "#a5b4fc" }),
    );
    back.userData.layer = 1;
    return back;
  });
  onBothFaces(group, () => {
    const front = new Mesh(
      slab(
        outline(-4, 4, HALF, 12, 22, 11),
        STEP * 2 + 2,
        2.5,
        PLATE_DEPTH / 2 + STEP * 2,
      ),
      gloss({ color: "#ffffff" }),
    );
    front.userData.layer = 2;
    return front;
  });

  return finish(ctx, group);
};
