import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const buildDir = process.env.NEXT_DIST_DIR ?? (existsSync(".next-qa/BUILD_ID") ? ".next-qa" : ".next");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: externalBaseUrl ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: externalBaseUrl ? undefined : {
    command: "npm run start",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { NEXT_DIST_DIR: buildDir },
  },
});
