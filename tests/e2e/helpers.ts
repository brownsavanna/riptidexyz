import { expect, test as base, type Page } from "@playwright/test";

/** Every test also fails on a page error or a browser console error. */
export const test = base.extend<{ watchErrors: void }>({
  watchErrors: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error" && !message.text().includes("404")) problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function signIn(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use the sample account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

export async function setDemo(page: Page, label: string) {
  await page.getByText("Prototype controls").click();
  await page.getByLabel(label).check();
}

export const PAGES = ["/", "/trade", "/gpu", "/liquidity", "/activity", "/portfolio", "/docs"];
