/**
 * Detects WebGL that is rendered by the CPU instead of a graphics card
 * (SwiftShader, llvmpipe, Microsoft Basic Render Driver…). Browsers fall
 * back to these when the GPU is blocklisted or missing; every frame then
 * runs on the main thread and the page stutters, so the site shows its
 * still images instead.
 *
 * Set `localStorage["allow-software-webgl"] = "1"` to use WebGL anyway
 * (the Playwright tests do, since headless browsers have no GPU).
 */
const SOFTWARE_RENDERERS =
  /swiftshader|llvmpipe|softpipe|software|basic render/i;

export const isSoftwareRenderer = (
  gl: WebGLRenderingContext | WebGL2RenderingContext,
) => {
  try {
    if (localStorage.getItem("allow-software-webgl") === "1") return false;
  } catch {
    // Storage can be blocked; fall through to the check.
  }
  const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = String(
    gl.getParameter(
      debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
    ) ?? "",
  );
  return SOFTWARE_RENDERERS.test(renderer);
};
