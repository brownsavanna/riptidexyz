import { expect, PAGES, signIn, test } from "./helpers";

test("dark mode is remembered on every page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(20, 11, 16)");
  }
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("light mode is the default, even on a computer set to dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

for (const signedIn of [false, true]) {
  test(`no page scrolls sideways, and controls are at least 44px, ${signedIn ? "signed in" : "signed out"}`, async ({ page, isMobile }) => {
    await page.goto("/");
    if (signedIn) await signIn(page);
    for (const width of isMobile ? [320, 360, 430] : [768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.getByText("Loading sample data")).toHaveCount(0);
        // Compared with the real screen width: a phone browser widens window.innerWidth to fit content that is too wide.
        const report = await page.evaluate((screenWidth) => {
          const controls = document.querySelectorAll<HTMLElement>("a, button, select, summary, textarea, label:has(input), input:not([type=radio]):not([type=checkbox])");
          const small = [...controls]
            .filter((element) => element.checkVisibility() && !element.classList.contains("sr-only"))
            .map((element) => ({ name: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40), box: element.getBoundingClientRect() }))
            .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
            .map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`);
          return { overflow: Math.max(0, document.documentElement.scrollWidth - screenWidth), small };
        }, width);
        expect(report, `${path} at ${width}px`).toEqual({ overflow: 0, small: [] });
      }
    }
  });
}

test("the menu reaches every page", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const [name, path] of [["Trade", "/trade"], ["GPU", "/gpu"], ["Liquidity", "/liquidity"], ["Activity", "/activity"], ["My GPUs", "/portfolio"], ["Docs", "/docs"], ["Dashboard", "/"]] as const) {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("the dashboard chart follows the chosen GPU and the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.locator("label", { hasText: "SWELL" }).click();
  const chart = page.getByRole("img", { name: /B200 rental price over 30 days/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/^Yesterday:/)).toBeVisible();
  await expect(page.getByText("Backing does not follow GPU rental prices.")).toBeVisible();
});

test("unknown pages offer a way back", async ({ page }) => {
  await page.goto("/missing");
  await page.getByRole("link", { name: "Go to the dashboard" }).click();
  await expect(page).toHaveURL(/\/$/);
});
