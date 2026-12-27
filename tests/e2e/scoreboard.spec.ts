import { expect, signIn, test } from "./helpers";

test("the live scoreboard counts sample activity and updates after a trade", async ({ page }) => {
  await page.goto("/activity");
  const board = page.getByRole("region", { name: "Live scoreboard" });
  const swaps = board.locator("div", { has: page.getByText("Swaps", { exact: true }) }).last();
  await expect(swaps).toContainText("144.20 USDG traded");
  await expect(board.getByText("Sample data")).toBeVisible();
  await signIn(page);
  await page.goto("/trade");
  await page.getByRole("button", { name: /^(Mint|Buy) SURGE Credits$/ }).click();
  await expect(page.getByText(/^Bought\./)).toBeVisible();
  await page.goto("/activity");
  await expect(swaps).toContainText("244.20 USDG traded");
});
