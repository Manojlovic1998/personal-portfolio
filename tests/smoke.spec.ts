import { expect, test, type Page } from "@playwright/test";
import { routes } from "./routes";

/** Collects uncaught errors and console errors while a page is open. */
const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
};

for (const route of routes) {
  test(`${route} renders without errors`, async ({ page }) => {
    const errors = watchErrors(page);
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    // Let scripts and the 3D stage start.
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
}

test("unknown pages get the 404 page", async ({ page }) => {
  const response = await page.goto("/does-not-exist/");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toBeVisible();
});

test("3D views become live", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-view3d]").first()).toHaveAttribute(
    "data-view3d-state",
    "ready",
    { timeout: 30_000 },
  );
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const route of routes) {
    test(`${route} shows all content at once`, async ({ page }) => {
      await page.goto(route);
      // Scroll-reveal content must not wait for scrolling.
      const hidden = await page
        .locator("[data-reveal], [data-reveal-group] > *, [data-hero-item]")
        .evaluateAll(
          (elements) =>
            elements.filter(
              (element) => Number(getComputedStyle(element).opacity) < 1,
            ).length,
        );
      expect(hidden).toBe(0);
    });
  }
});
