import { defineConfig } from "@playwright/test";

const PORT = 4191;

// PIT_CHROMIUM points at a local Chromium build when Playwright's own is not installed.
const CHROMIUM = process.env.PIT_CHROMIUM || undefined;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 30_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        browserName: "chromium",
        viewport: { width: 1400, height: 1000 },
        launchOptions: {
          executablePath: CHROMIUM,
        },
      },
    },
  ],
  webServer: {
    command: `npx vite build --mode replay && npx vite preview --mode replay --outDir dist-replay --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
