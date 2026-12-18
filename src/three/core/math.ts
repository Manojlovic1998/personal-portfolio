/**
 * Frame-rate independent exponential smoothing toward `target`.
 * `lambda` is the responsiveness: higher reaches the target faster
 * (about 63% of the way after 1/lambda seconds).
 */
export const damp = (
  current: number,
  target: number,
  lambda: number,
  dt: number,
) => current + (target - current) * (1 - Math.exp(-lambda * dt));

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
