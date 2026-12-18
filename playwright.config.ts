import { defineConfig, devices } from "@playwright/test";

// dist/ is served by tests/serve.mjs on a port of its own, so an open
// `npm run preview` (port 4321) never gets tested in place of the build.
const PORT = 4329;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Smoke and accessibility tests against the built site (`npm run build`
 * first). Run with `npm test`.
 */
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "off",
    // Headless browsers render WebGL in software; the site normally shows
    // posters then (src/three/core/gpu.ts), but the tests exercise the 3D.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: BASE_URL,
          localStorage: [{ name: "allow-software-webgl", value: "1" }],
        },
      ],
    },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `node tests/serve.mjs ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
