import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const PORT = 4191;

// Playwright 1.64 expects Chromium 1259, which is not in the shared browser folder. The headless
// shell 1255 that is there is used instead, when it is present; otherwise Playwright's own browser.
const LOCAL_HEADLESS_SHELL =
  "D:/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe";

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
          executablePath: existsSync(LOCAL_HEADLESS_SHELL) ? LOCAL_HEADLESS_SHELL : undefined,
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
