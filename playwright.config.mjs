// End-to-end tests of the Kai demo in a headless browser, against the real backend over the seeded test database.
// Run them with `npm run test:e2e` (tests/stack/run.sh starts both servers first); see tests/README.md.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "kai-demo/tests/e2e",
  // One browser, one test at a time: the specs share one database and the journeys run in order.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "test-results/e2e-report" }]],
  outputDir: "test-results/e2e",
  use: {
    baseURL: process.env.FE_URL || "http://127.0.0.1:18701/kai-demo/",
    headless: true,
    locale: "en-US",
    timezoneId: "Asia/Taipei",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
