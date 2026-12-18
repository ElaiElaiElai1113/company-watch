import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  webServer: {
    command: "npm run demo -- --port 4482 --strictPort",
    url: "http://127.0.0.1:4482",
  },
  use: {
    baseURL: "http://127.0.0.1:4482",
    launchOptions: { executablePath: process.env.CHROMIUM_BIN },
  },
});
