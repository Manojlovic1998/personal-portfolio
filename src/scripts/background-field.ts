/**
 * The ambient background behind every page: a field of soft dots that
 * drifts slowly, parts around the mouse, sends a ripple out from each click
 * and shifts colour with the section in view (`data-field-tone` on a
 * section: "violet", "aqua" or "rose").
 *
 * It sits behind the page content, so it can't share the 3D stage's canvas
 * (that one is drawn over the content). It uses its own small WebGL canvas
 * with plain WebGL, no three.js, so pages without 3D views stay light: one
 * draw call, every dot's motion computed in the vertex shader.
 *
 * Reduced motion: drawn once, still, with no cursor or click reactions.
 * Paused while the tab is hidden. Without WebGL, or with WebGL rendered in
 * software (no usable GPU), there is simply no field.
 */

import { isSoftwareRenderer } from "../three/core/gpu";

const TONES = {
  violet: [0.56, 0.34, 1],
  aqua: [0.31, 0.85, 0.78],
  rose: [1, 0.44, 0.68],
} as const satisfies Record<string, readonly [number, number, number]>;
type Tone = keyof typeof TONES;

/** Distance between dots, in CSS pixels. */
const SPACING = { desktop: 26, mobile: 30 };
/** How strongly the dots show, per theme. */
const ALPHA = { light: 0.32, dark: 0.5 };
/** Dots scroll at this fraction of the page's speed (depth). */
const PARALLAX = 0.3;
const MAX_PIXEL_RATIO = 1.5;

const vertexShader = /* glsl */ `
  attribute vec2 aPosition;
  attribute float aSeed;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uScroll;
  uniform float uSpacing;
  uniform vec2 uField;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform vec3 uRipple;
  uniform float uPixelRatio;
  varying float vBright;

  void main() {
    // Scroll with depth, wrapping rows that leave the field.
    vec2 p = aPosition;
    p.y = mod(p.y - uScroll * ${PARALLAX.toFixed(2)}, uField.y) - uSpacing;

    // Slow individual drift.
    float phase = aSeed * 6.2832;
    p += vec2(sin(uTime * 0.31 + phase), cos(uTime * 0.23 + phase * 1.7)) * 3.0;

    // Part around the cursor.
    vec2 fromPointer = p - uPointer;
    float pointerDistance = length(fromPointer);
    float near = uPointerStrength * smoothstep(150.0, 0.0, pointerDistance);
    p += fromPointer / max(pointerDistance, 0.001) * near * 26.0;

    // A ring travelling out from the last click, fading as it goes.
    float age = uTime - uRipple.z;
    vec2 fromRipple = p - uRipple.xy;
    float rippleDistance = length(fromRipple);
    float front = rippleDistance - age * 520.0;
    float ring = age >= 0.0 && age < 3.0
      ? exp(-front * front / 2400.0) * exp(-age * 1.6)
      : 0.0;
    p += fromRipple / max(rippleDistance, 0.001) * ring * 16.0;

    float twinkle = 0.75 + 0.25 * sin(uTime * 0.8 + phase * 3.0);
    vBright = clamp(0.4 * twinkle + max(near, ring) * 0.9, 0.0, 1.0);
    gl_PointSize = (1.8 + near * 1.6 + ring * 2.4) * uPixelRatio * 2.0;

    vec2 clip = p / uResolution * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vBright;

  void main() {
    // A soft round dot: solid core, faded edge.
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float shape = smoothstep(1.0, 0.35, d);
    float alpha = shape * vBright * uAlpha;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

const compile = (gl: WebGLRenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader) ?? "shader error");
  return shader;
};

const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

const isDark = () => document.documentElement.classList.contains("dark");

let started = false;

export const initBackgroundField = () => {
  if (started) return;
  started = true;
  if (window.matchMedia("(forced-colors: active)").matches) return;

  const root = document.querySelector<HTMLElement>("[data-stage-root]");
  if (!root) return;

  const canvas = document.createElement("canvas");
  canvas.className = "page-field";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    powerPreference: "low-power",
  });
  // Without a GPU every frame would run on the CPU: skip the decoration.
  if (!gl || isSoftwareRenderer(gl)) return;

  const program = gl.createProgram()!;
  try {
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader));
  } catch (error) {
    console.warn("[background-field]", error);
    return;
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.enable(gl.BLEND);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    resolution: uniform("uResolution"),
    time: uniform("uTime"),
    scroll: uniform("uScroll"),
    spacing: uniform("uSpacing"),
    field: uniform("uField"),
    pointer: uniform("uPointer"),
    pointerStrength: uniform("uPointerStrength"),
    ripple: uniform("uRipple"),
    pixelRatio: uniform("uPixelRatio"),
    color: uniform("uColor"),
    alpha: uniform("uAlpha"),
  };

  const positionBuffer = gl.createBuffer();
  const seedBuffer = gl.createBuffer();
  const aPosition = gl.getAttribLocation(program, "aPosition");
  const aSeed = gl.getAttribLocation(program, "aSeed");
  let count = 0;

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const finePointer = window.matchMedia("(pointer: fine)").matches;

  // --- Layout ---------------------------------------------------------------
  let width = 0;
  let height = 0;
  let spacing = SPACING.desktop;
  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.resolution, width, height);
    gl.uniform1f(u.pixelRatio, pixelRatio);

    spacing = width < 768 ? SPACING.mobile : SPACING.desktop;
    const columns = Math.ceil(width / spacing) + 2;
    const rows = Math.ceil(height / spacing) + 3;
    count = columns * rows;
    const positions = new Float32Array(count * 2);
    const seeds = new Float32Array(count);
    // Fixed pseudo-random jitter, so the grid looks loose but doesn't
    // reshuffle on every resize.
    const random = (i: number) => {
      const x = Math.sin(i * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let row = 0, i = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++, i++) {
        const offset = row % 2 ? spacing / 2 : 0;
        positions[i * 2] =
          (column - 1) * spacing + offset + (random(i) - 0.5) * spacing * 0.5;
        positions[i * 2 + 1] =
          row * spacing + (random(i + 7) - 0.5) * spacing * 0.5;
        seeds[i] = random(i + 13);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, seedBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aSeed);
    gl.vertexAttribPointer(aSeed, 1, gl.FLOAT, false, 0, 0);
    gl.uniform1f(u.spacing, spacing);
    gl.uniform2f(u.field, columns * spacing, rows * spacing);
  };

  // --- Theme and tone -------------------------------------------------------
  let dark = isDark();
  const applyBlending = () =>
    // Dark mode adds light (a soft glow); light mode lays ink over the page.
    dark
      ? gl.blendFunc(gl.ONE, gl.ONE)
      : gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  applyBlending();

  const sections = [
    ...document.querySelectorAll<HTMLElement>("[data-field-tone]"),
  ];
  const toneInView = (): Tone => {
    const middle = window.innerHeight / 2;
    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      if (rect.top <= middle && rect.bottom >= middle) {
        const tone = section.dataset.fieldTone as Tone;
        if (tone in TONES) return tone;
      }
    }
    return "violet";
  };
  const color: number[] = [...TONES[toneInView()]];
  let alpha = dark ? ALPHA.dark : ALPHA.light;

  // --- Input ----------------------------------------------------------------
  const pointer = { x: -9999, y: -9999, strength: 0, target: 0 };
  const ripple = { x: 0, y: 0, start: -10 };
  let time = 0;

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.target = 1;
  };
  const onPointerLeave = () => (pointer.target = 0);
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    ripple.x = event.clientX;
    ripple.y = event.clientY;
    ripple.start = time;
  };

  // --- Frame ----------------------------------------------------------------
  let frame = 0;
  let last = 0;
  const draw = () => {
    gl.uniform1f(u.time, time);
    gl.uniform1f(u.scroll, window.scrollY);
    gl.uniform2f(u.pointer, pointer.x, pointer.y);
    gl.uniform1f(u.pointerStrength, pointer.strength);
    gl.uniform3f(u.ripple, ripple.x, ripple.y, ripple.start);
    gl.uniform3f(u.color, color[0], color[1], color[2]);
    gl.uniform1f(u.alpha, alpha);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, count);
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = Math.min((now - (last || now)) / 1000, 0.1);
    last = now;
    time += dt;
    pointer.strength = damp(pointer.strength, pointer.target, 5, dt);
    const tone = TONES[toneInView()];
    for (let i = 0; i < 3; i++) color[i] = damp(color[i], tone[i], 2.5, dt);
    alpha = damp(alpha, dark ? ALPHA.dark : ALPHA.light, 4, dt);
    draw();
    schedule();
  };
  const schedule = () => {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  };

  // Reduced motion: no loop; redraw only when something changes.
  const redrawStill = () => {
    const tone = TONES[toneInView()];
    for (let i = 0; i < 3; i++) color[i] = tone[i];
    alpha = dark ? ALPHA.dark : ALPHA.light;
    draw();
  };
  const refresh = reducedMotion ? redrawStill : schedule;

  new MutationObserver(() => {
    if (isDark() === dark) return;
    dark = !dark;
    applyBlending();
    refresh();
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });

  window.addEventListener("resize", () => {
    resize();
    refresh();
  });
  if (reducedMotion) {
    window.addEventListener("scroll", redrawStill, { passive: true });
  } else {
    if (finePointer) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeave);
      window.addEventListener("blur", onPointerLeave);
    }
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("visibilitychange", () => {
      last = 0;
      schedule();
    });
  }

  resize();
  // Above the page's colour glow, below everything else.
  const glow = root.querySelector(".page-glow");
  if (glow) glow.after(canvas);
  else root.prepend(canvas);
  refresh();
  requestAnimationFrame(() => canvas.classList.add("is-ready"));
};
