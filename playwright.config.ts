import { defineConfig, devices } from "@playwright/test";

const PORT = 3310;
const BASE_URL = `http://localhost:${PORT}`;

// The browser tests get their own PGlite directory, wiped before the server starts, so every
// run begins from the seeded demo data and never touches the dev database in .data/pglite.
// (Playwright starts webServer before globalSetup, so the wipe lives in the command itself.)
const E2E_DATA_DIR = ".data/e2e";

export default defineConfig({
  testDir: "./tests/e2e",
  // All tests share one server and one database, and the sharing test builds on the editing test.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Normally Playwright's own Chromium (`npx playwright install chromium`). This escape hatch
        // points at another local Chromium build when that download isn't available.
        launchOptions: process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {},
      },
    },
  ],
  webServer: {
    // A production build, like the deployed app; `next dev` compiles on first visit and is flaky to time.
    command: `rm -rf ${E2E_DATA_DIR} && npm run build && npx next start -p ${PORT}`,
    url: `${BASE_URL}/api/health`,
    env: { PGLITE_DATA_DIR: E2E_DATA_DIR },
    // Never reuse a server that is already running: it would be pointed at some other database.
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
