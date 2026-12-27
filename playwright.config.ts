import { defineConfig, devices } from "@playwright/test";

const PORT = 3000;

/** Uses the Microsoft Edge that ships with Windows, so no browser download is needed. Run `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, channel: "msedge", screenshot: "only-on-failure", colorScheme: "light" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Edge"], viewport: { width: 1280, height: 900 } } },
    { name: "phone", use: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } },
  ],
  webServer: { command: `npx next start --port ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 60_000 },
});
