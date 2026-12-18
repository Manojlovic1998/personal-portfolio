// Renders a still poster of every 3D scene into src/assets/posters/.
// Posters show while a scene loads and replace it where WebGL is unavailable.
//
//   npm run posters                                   # starts its own dev server
//   npm run posters -- --url http://localhost:4321    # or reuse a running one
//   npm run posters -- --only agentdock               # just some scenes
//
// Opens each page with reduced motion (so models
// sit still at their starting pose) and asks the stage to render the view
// alone at a fixed size. Needs a Playwright Chromium (`npx playwright install chromium`).
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import sharp from "sharp";

// Keep in sync with POSTER_ASPECT and displayHeight in the View3D components.
const POSTER_ASPECT = 2.6;
const SCENES = [
  { name: "avatar", page: "/", displayHeight: 494 },
  { name: "nblocks", page: "/work/nebulr/nblocks/", displayHeight: 368 },
  {
    name: "northwhistle",
    page: "/work/nebulr/northwhistle/",
    displayHeight: 368,
  },
  { name: "agentdock", page: "/work/agentdock/", displayHeight: 368 },
  {
    name: "themeforge",
    page: "/work/themeforge-headless-ui/",
    displayHeight: 368,
  },
];
// `--only agentdock,themeforge` captures just those scenes.
const onlyFlag = process.argv.indexOf("--only");
const ONLY = onlyFlag > -1 ? process.argv[onlyFlag + 1].split(",") : undefined;
const urlFlag = process.argv.indexOf("--url");
const EXISTING_SERVER = urlFlag > -1 ? process.argv[urlFlag + 1] : undefined;
const PORT = 4399;
const BASE = (EXISTING_SERVER ?? `http://localhost:${PORT}`).replace(/\/$/, "");
const OUT_DIR = new URL("../src/assets/posters/", import.meta.url);

const waitForServer = async (timeoutMs = 60_000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Dev server did not start");
};

// Astro allows one dev server per project: stop yours first, or pass --url.
const server = EXISTING_SERVER
  ? undefined
  : spawn("npx", ["astro", "dev", "--port", String(PORT)], {
      stdio: "ignore",
      detached: true,
    });

try {
  await waitForServer();
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  // SwiftShader is a software renderer, which the site skips by default.
  await context.addInitScript(() =>
    localStorage.setItem("allow-software-webgl", "1"),
  );
  for (const { name, page: path, displayHeight } of SCENES.filter(
    ({ name }) => !ONLY || ONLY.includes(name),
  )) {
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      console.error("page error:", error.message),
    );
    const selector = `[data-view3d="${name}"]`;
    await page.goto(BASE + path, { waitUntil: "load" });
    await page.locator(selector).scrollIntoViewIfNeeded();
    await page.waitForSelector(`${selector}[data-view3d-state="ready"]`, {
      timeout: 60_000,
    });

    const height = displayHeight * 2;
    const width = Math.round(height * POSTER_ASPECT);
    const dataUrl = await page.evaluate(
      ([s, w, h]) => window.__captureView(s, w, h),
      [selector, width, height],
    );
    if (!dataUrl) throw new Error(`Could not capture "${name}"`);

    const png = Buffer.from(dataUrl.split(",")[1], "base64");
    const output = new URL(`${name}.webp`, OUT_DIR);
    await sharp(png)
      .webp({ quality: 82, alphaQuality: 90 })
      .toFile(output.pathname);
    console.log(`${name}: ${width}x${height}`);
    await page.close();
  }

  await browser.close();
} finally {
  if (server?.pid) {
    try {
      process.kill(-server.pid);
    } catch {
      // Already exited.
    }
  }
}
