import { expect, setDemo, signIn, test } from "./helpers";

test("buying: quotes before sign-in, then buys at the best route", async ({ page }) => {
  await page.goto("/trade");
  await expect(page.getByText("Best route")).toBeVisible();
  await expect(page.getByText("Minimum received")).toBeVisible();
  await page.getByRole("button", { name: /^(Mint|Buy) SURGE Credits$/ }).click();
  await page.getByRole("button", { name: "Use a passkey" }).click();
  await page.getByRole("button", { name: "25%", exact: true }).click();
  await expect(page.getByLabel("USDG to spend")).toHaveValue("625");
  await page.getByRole("button", { name: "50%", exact: true }).click();
  await expect(page.getByLabel("USDG to spend")).toHaveValue("1250");
  await page.getByRole("button", { name: /^(Mint|Buy) SURGE Credits$/ }).click();
  await expect(page.getByText(/^Bought\. You received .* SURGE through/)).toBeVisible();
  await expect(page.getByText("You have 1,250.00 USDG")).toBeVisible();
  await page.goto("/activity");
  await expect(page.getByRole("listitem").filter({ hasText: "You" }).first()).toContainText("1,250.00 USDG");
});

test("selling: sells the full balance and shows errors clearly", async ({ page }) => {
  await page.goto("/trade");
  await signIn(page);
  await page.locator("label", { hasText: /^Sell$/ }).click();
  await page.locator("label", { hasText: "EDDY" }).click();
  await page.getByLabel("EDDY to sell").fill("9999");
  await expect(page.getByText("You have 85 EDDY. Enter a smaller amount.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Redeem|Sell) EDDY Credits$/ })).toBeDisabled();
  await page.getByRole("button", { name: "Max", exact: true }).click();
  await page.getByRole("button", { name: "1%", exact: true }).click();
  await setDemo(page, "Make the next action fail");
  await page.getByRole("button", { name: /^(Redeem|Sell) EDDY Credits$/ }).click();
  await expect(page.getByText("The network did not confirm this in time.")).toBeVisible();
  await expect(page.getByText("You have 85 EDDY")).toBeVisible();
  await page.getByRole("button", { name: /^(Redeem|Sell) EDDY Credits$/ }).click();
  await expect(page.getByText(/^Sold\. You received/)).toBeVisible();
  await expect(page.getByText("You have 0 EDDY")).toBeVisible();
});

test("trading a credit without a pool uses the Vault", async ({ page }) => {
  await page.goto("/trade");
  await page.locator("label", { hasText: "SWELL" }).click();
  await expect(page.getByText("SWELL has no trading pool yet.")).toBeVisible();
  await page.getByLabel("Slippage limit in percent").fill("50");
  await expect(page.getByText("Enter a slippage limit from 0% to 10%.")).toBeVisible();
});

test("renting: launches with credits and survives a refresh", async ({ page }) => {
  await page.goto("/gpu");
  await expect(page.getByText("Total", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "8 h", exact: true }).click();
  await page.getByLabel("Sort by").selectOption("uptime");
  await page.locator("label", { hasText: "Sample Operator A" }).click();
  await page.locator("label", { hasText: "SSH key" }).click();
  await page.getByRole("button", { name: "Launch GPU" }).click();
  await page.getByRole("button", { name: "Use the sample account" }).click();
  await page.getByRole("button", { name: "Launch GPU" }).click();
  await expect(page.getByText(/Paste your SSH public key/)).toBeVisible();
  await page.getByRole("button", { name: "Use a sample key" }).click();
  await page.getByRole("button", { name: "Launch GPU" }).click();
  const rental = page.getByRole("region", { name: "Your new rental" });
  await expect(rental.getByText("Paid", { exact: true })).toBeVisible();
  await expect(rental.getByText("Starting", { exact: true })).toBeVisible();
  await page.reload();
  await page.goto("/portfolio");
  const card = page.getByRole("article", { name: "Rental R-1006" });
  await expect(card.getByText("Running", { exact: true })).toBeVisible();
  await expect(card.getByText(/^ssh riptyde@sample-gpu\.invalid/)).toBeVisible();
  await expect(card.getByText("8 h", { exact: true })).toBeVisible();
});

test("refunding: a failed health check returns the payment and the deposit", async ({ page }) => {
  await page.goto("/gpu");
  await signIn(page);
  await page.locator("label", { hasText: "Pay with USDG" }).click();
  await setDemo(page, "Make the next GPU health check fail");
  await page.getByRole("button", { name: "Launch GPU" }).click();
  await expect(page.getByText(/did not pass its health check\. We returned 10\.74 USDG/)).toBeVisible();
  await page.goto("/portfolio");
  await expect(page.getByText("2,501.76 USDG")).toBeVisible();
});

test("refunding: claims a broken GPU, and ends a healthy one early", async ({ page }) => {
  await page.goto("/portfolio");
  await expect(page.getByText("Sign in to see your GPUs")).toBeVisible();
  await signIn(page);
  await expect(page.getByText(/Your H100 rental ends in \d+ min/)).toBeVisible();
  const broken = page.getByRole("article", { name: "Rental R-1003" });
  await broken.getByRole("button", { name: "Claim refund" }).click();
  await expect(broken).toHaveCount(0);
  await expect(page.getByText("The GPU stopped working")).toBeVisible();

  const healthy = page.getByRole("article", { name: "Rental R-1004" });
  await healthy.getByRole("button", { name: "Copy" }).click();
  await healthy.getByRole("button", { name: "Report a problem" }).click();
  await expect(healthy.getByText(/passed its health check/)).toBeVisible();
  await healthy.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "Keep it running" }).click();
  await healthy.getByRole("button", { name: "End early" }).click();
  await page.getByRole("button", { name: "End rental" }).click();
  await expect(page.getByText("You ended it early")).toBeVisible();
  await expect(page.getByText("No active rentals")).toBeVisible();
});

test("refunding: breaks a working GPU and claims it", async ({ page }) => {
  await page.goto("/portfolio");
  await signIn(page);
  const card = page.getByRole("article", { name: "Rental R-1004" });
  await card.getByRole("button", { name: "Break this GPU (demo)" }).click();
  await card.getByRole("button", { name: "Claim refund" }).click();
  await expect(page.getByText("The GPU stopped working")).toBeVisible();
});

test("reservations: hold, cancel, hold again and start", async ({ page }) => {
  await page.goto("/gpu");
  await signIn(page);
  for (const id of ["R-1005", "R-1008"]) {
    await page.goto("/gpu");
    await page.locator("label", { hasText: "Pay with USDG" }).click();
    await page.locator("label", { hasText: "Hold for 30 min" }).click();
    await page.getByRole("button", { name: "Launch GPU" }).click();
    await page.getByRole("link", { name: "Open My GPUs" }).click();
    const card = page.getByRole("article", { name: `Rental ${id}` });
    if (id === "R-1005") {
      await card.getByRole("button", { name: "Cancel reservation" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel reservation" }).click();
      await expect(page.getByText("You cancelled the reservation")).toBeVisible();
    } else {
      await card.getByRole("button", { name: "Start GPU" }).click();
      await expect(card.getByText("Running", { exact: true })).toBeVisible();
    }
  }
});

test("adding liquidity: moves fees and opens a pool", async ({ page }) => {
  await page.goto("/liquidity");
  await expect(page.getByRole("button", { name: "Add to pool: DRIFT" })).toBeDisabled();
  await page.getByRole("button", { name: "Add to pool: SWELL" }).click();
  await page.getByRole("button", { name: "Use the sample account" }).click();
  await page.getByRole("button", { name: "Add to pool: SWELL" }).click();
  await expect(page.getByText(/of fees was added to the SWELL pool/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to pool: SWELL" })).toBeDisabled();
  await page.goto("/trade");
  await page.locator("label", { hasText: "SWELL" }).click();
  await expect(page.getByText("SWELL has no trading pool yet.")).toHaveCount(0);
});

test("the trade button names the route it uses, and a credit card chooses the credit", async ({ page }) => {
  await page.goto("/trade");
  await page.getByRole("region", { name: "Live GPU credits" }).getByRole("button", { name: /^SWELL/ }).click();
  await expect(page.locator("label", { hasText: "SWELL" }).getByRole("radio")).toBeChecked();
  await expect(page.getByRole("button", { name: "Mint SWELL Credits" })).toBeVisible();
  await expect(page.getByText("0.25% vault fee · Instant settlement")).toBeVisible();
  for (const side of ["Buy", "Sell"]) {
    await page.locator("label", { hasText: new RegExp(`^${side}$`) }).click();
    for (const credit of ["SURGE", "CREST", "EDDY"]) {
      await page.locator("label", { hasText: credit }).click();
      await page.getByRole("textbox", { name: side === "Buy" ? "USDG to spend" : `${credit} to sell` }).fill("20");
      const vault = (await page.getByRole("heading", { name: "Vault", exact: true }).locator("..").textContent())!.includes("Best route");
      const verb = side === "Buy" ? (vault ? "Mint" : "Buy") : vault ? "Redeem" : "Sell";
      await expect(page.getByRole("button", { name: `${verb} ${credit} Credits` })).toBeVisible();
      await expect(page.getByText(vault ? "0.25% vault fee ·" : "0.05% pool fee ·")).toBeVisible();
    }
  }
});

test("the home page leads to renting and trading, and names each credit's real GPU", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rent GPUs with dollar-backed credits.");
  for (const [text, path] of [["SURGE · H100", "SURGE"], ["CREST · H200", "CREST"], ["SWELL · B200", "SWELL"], ["EDDY · A100", "EDDY"], ["DRIFT · L40S", "DRIFT"]] as const)
    await expect(page.getByRole("list", { name: "Compute credits" }).getByRole("link", { name: text })).toHaveAttribute("href", `/trade?credit=${path}`);
  await page.getByRole("link", { name: "Trade Credits" }).click();
  await expect(page).toHaveURL(/\/trade$/);
  await page.goto("/");
  await page.getByRole("link", { name: "Launch a GPU" }).click();
  await expect(page).toHaveURL(/\/gpu$/);
});

test("activity filters narrow the list and can be cleared", async ({ page }) => {
  await page.goto("/activity");
  await expect(page.getByText("8 results")).toBeVisible();
  for (const type of ["Mint", "Redeem", "Swap", "Rent", "Refund", "Seed"]) {
    await page.locator("label.choice", { hasText: new RegExp(`^${type}$`) }).click();
    await expect(page.getByText(/^[12] results?$/)).toBeVisible();
  }
  await page.getByLabel("Only my activity").check();
  await expect(page.getByText("Nothing matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("8 results")).toBeVisible();
});

test("sign-in: checks the email, explains a missing wallet, and signs out", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByText("No wallet was found in this browser.")).toBeVisible();
  await page.getByRole("button", { name: "Sign in another way" }).click();
  await page.getByLabel("Email address").fill("nope");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(page.getByText("Enter a full email address")).toBeVisible();
  await page.getByLabel("Email address").fill("name@example.com");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("resetting restores the sample data and cancels an action in progress", async ({ page }) => {
  await page.goto("/liquidity");
  await signIn(page);
  await page.getByText("Prototype controls").click();
  const add = page.getByRole("button", { name: "Add to pool: SURGE" });
  const reset = page.getByRole("button", { name: "Reset sample data" });
  await add.click();
  await expect(page.getByText(/of fees was added to the SURGE pool/)).toBeVisible();
  await expect(add).toBeDisabled();
  await reset.click();
  await expect(add).toBeEnabled();

  await page.evaluate(() => {
    const press = (find: (button: HTMLButtonElement) => boolean) => [...document.querySelectorAll("button")].find(find)?.click();
    press((button) => button.ariaLabel === "Add to pool: SURGE");
    press((button) => button.textContent === "Reset sample data");
  });
  await expect(page.getByText("The sample data was reset, so this was cancelled.")).toBeVisible();
  await expect(add).toBeEnabled();
});

test("the dashboard explains the product and points agents to a working API", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("Riptyde lets humans and AI agents rent GPUs in one click using dollar-backed compute credits, with escrow deposits that automatically refund you if a GPU fails.")).toBeVisible();
  await page.getByRole("link", { name: "Connect an AI agent" }).click();
  await expect(page.getByRole("heading", { name: "Agent API" })).toBeInViewport();

  const order = { gpu: "H100", hours: 4, operatorId: "sample-operator-c", payWith: "credits", maxPayment: 4, simulateFailure: true };
  const created = await request.post("/api/v1/rentals", { data: order, headers: { "Idempotency-Key": `test-${Date.now()}-${Math.random()}` } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await expect.poll(async () => (await (await request.get(`/api/v1/rentals/${id}`)).json()).status, { timeout: 15_000 }).toBe("refunded");
});

test("a GPU that breaks is refunded without asking", async ({ page }) => {
  await page.clock.install();
  await page.goto("/portfolio");
  await signIn(page);
  const card = page.getByRole("article", { name: "Rental R-1004" });
  await card.getByRole("button", { name: "Break this GPU (demo)" }).click();
  await expect(card.getByText(/will be refunded from escrow automatically/)).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(card).toHaveCount(0);
  await expect(page.getByText("The GPU stopped working").first()).toBeVisible();
});

test("redeeming for a GPU: shows what is redeemed, uses all credits and offers to buy more", async ({ page }) => {
  await page.goto("/trade");
  await page.locator("label", { hasText: "EDDY" }).click();
  await page.getByRole("link", { name: "Redeem EDDY for GPU" }).click();
  await expect(page.getByRole("heading", { name: "Redeem for GPU" })).toBeVisible();
  await expect(page.locator("label", { hasText: "EDDY" }).getByRole("radio")).toBeChecked();
  await expect(page.getByText("You redeem")).toBeVisible();
  await signIn(page);
  await page.getByRole("button", { name: /^Use my EDDY: up to/ }).click();
  await expect(page.getByLabel("Hours")).not.toHaveValue("4");
  await page.getByRole("button", { name: "Launch GPU" }).click();
  await expect(page.getByRole("region", { name: "Your new rental" }).getByText("Running", { exact: true })).toBeVisible();
  await page.locator("label", { hasText: "SWELL" }).click();
  await expect(page.getByText("You do not have enough SWELL.")).toBeVisible();
  await page.getByRole("link", { name: "buy SWELL" }).click();
  await expect(page.locator("label", { hasText: "SWELL" }).getByRole("radio")).toBeChecked();
});
