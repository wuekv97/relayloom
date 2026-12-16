import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5174",
    viewport: { width: 1440, height: 900 },
    timezoneId: "UTC",
    locale: "en-US",
    trace: "retain-on-failure",
  },
});
