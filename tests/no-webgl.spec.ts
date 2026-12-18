import { expect, test } from "@playwright/test";
import { caseStudies } from "./routes";

// A browser without WebGL: the 3D views show their poster images instead,
// the background field is left out, and nothing throws.
test.use({
  launchOptions: { args: ["--disable-webgl", "--disable-3d-apis"] },
});

const routes = [
  "/",
  ...caseStudies.filter((route) => route.includes("nebulr")),
];

for (const route of routes) {
  test(`${route} falls back to the poster images`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(route);
    const view = page.locator("[data-view3d]").first();
    await expect(view).toHaveAttribute("data-view3d-state", "unsupported");
    await expect(view.locator(".view3d-poster")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("canvas.page-field")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
