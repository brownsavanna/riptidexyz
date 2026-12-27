import { expect, mockOffers, OFFERS, PAGES, test } from "./helpers";

test.beforeEach(({ page }) => mockOffers(page));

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

test("no page scrolls sideways, and controls are at least 44px", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const width of isMobile ? [320, 360, 430] : [768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByText("Loading", { exact: true })).toHaveCount(0);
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

test("the menu reaches every page", async ({ page, isMobile }) => {
  await page.goto("/");
  for (const [name, path] of [["Trade", "/trade"], ["GPU", "/gpu"], ["Reserves", "/liquidity"], ["Activity", "/activity"], ["My GPUs", "/portfolio"], ["Docs", "/docs"], ["Dashboard", "/"]] as const) {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("the dashboard lists live GPUs and opens the chosen one", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Rent H100 PCIe from Texel for $2.02 an hour" })).toBeVisible();
  await page.locator("label", { hasText: "SWELL" }).click();
  await expect(page.getByText("No B200 is free right now")).toBeVisible();
  await page.locator("label", { hasText: "EDDY" }).click();
  await page.getByRole("link", { name: "Rent A100 SXM from LATENS for $0.54 an hour" }).click();
  await expect(page.getByRole("radio", { name: /A100 SXM\s*LATENS/ })).toBeChecked();
  await expect(page.getByLabel("Hours")).toHaveValue("1");
});

test("the GPU page checks the length and the SSH key, and hides GPUs that cannot be paid for", async ({ page }) => {
  await page.goto("/gpu");
  await expect(page.getByRole("radio", { name: /H100 PCIe\s*Texel/ })).toBeChecked();
  await expect(page.getByText("LATENS lists 1 more H100 offer that cannot be paid for from a wallet")).toBeVisible();
  await page.getByLabel("Minutes").fill("5");
  await expect(page.getByText("Enter a whole number from 10 to 1,440.")).toBeVisible();
  await page.getByRole("button", { name: "10 min" }).click();
  await expect(page.getByText("0.34 USDG")).toBeVisible();
  await page.getByLabel("SSH public key").fill("-----BEGIN OPENSSH PRIVATE KEY-----");
  await page.getByLabel("SSH public key").blur();
  await expect(page.getByText(/That is a private key|private key/).last()).toBeVisible();
  await page.getByRole("button", { name: "Connect Wallet to rent" }).click();
  await expect(page.getByRole("dialog", { name: "Connect Wallet" })).toBeVisible();
});

test("a provider that is down is named, and no GPU is made up", async ({ page }) => {
  await mockOffers(page, { offers: OFFERS.filter(({ provider }) => provider === "texel"), errors: [{ provider: "latens", message: "LATENS is not showing its GPUs right now." }], updatedAt: 1 });
  await page.goto("/gpu");
  await expect(page.getByText("LATENS is not showing its GPUs right now.")).toBeVisible();
  await mockOffers(page, { nothing: true }, 502);
  await page.reload();
  await expect(page.getByText("Live GPU prices are not available right now.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /H100 PCIe/ })).toHaveCount(0);
});

test("unknown pages offer a way back", async ({ page }) => {
  await page.goto("/missing");
  await page.getByRole("link", { name: "Go to the dashboard" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("the deploy page is not on the public website", async ({ page }) => {
  expect((await page.goto("/deploy"))?.status()).toBe(404);
});

test("no page carries an old label", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.locator("body").innerText(), path).not.toMatch(/prototype|sample|\bdemo\b|planned|testnet|faucet/i);
  }
});
