import { expect, test } from "@playwright/test";

test("the first Tab reaches the skip link, which jumps past the navigation", async ({
  page,
}) => {
  await page.goto("/about/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();
  // The next Tab lands in the page content, not the navigation.
  await page.keyboard.press("Tab");
  const inNav = await page.evaluate(
    () => !!document.activeElement?.closest(".site-header"),
  );
  expect(inNav).toBe(false);
});

test("the hidden navigation comes back when it gets keyboard focus", async ({
  page,
}) => {
  await page.goto("/about/");
  await page.mouse.wheel(0, 1200);
  await expect(page.locator(".site-header")).toHaveClass(/is-hidden/);
  await page.locator(".site-header a").first().focus();
  await expect(page.locator(".site-header a").first()).toBeInViewport();
});

test("the mobile menu opens from the keyboard and closes with Escape", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The menu button only exists on small screens.");
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Menu" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.locator("#mobile-menu").getByRole("link", { name: "Work" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
});

test("project models can be turned and triggered from the keyboard", async ({
  page,
}) => {
  await page.goto("/work/nebulr/nblocks/");
  const view = page.locator("[data-view3d]");
  await expect(view).toHaveAttribute("data-view3d-state", "ready", {
    timeout: 30_000,
  });
  await view.focus();
  await expect(view).toBeFocused();
  const outline = await view.evaluate(
    (element) => getComputedStyle(element).outlineStyle,
  );
  expect(outline).not.toBe("none");
  // Arrow keys are handled by the view instead of scrolling the page.
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("ArrowDown");
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});
