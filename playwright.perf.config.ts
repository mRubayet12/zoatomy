import { defineConfig, devices } from "@playwright/test";

/**
 * Performance and look measurement on this machine's real GPU (CLAUDE.md §8.5), unlike the e2e
 * config, which forces software WebGL for determinism. Run: pnpm perf:measure (after pnpm build).
 */
export default defineConfig({
  testDir: "perf",
  reporter: "list",
  timeout: 120_000,
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  },
  projects: [
    {
      name: "gpu",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        launchOptions: {
          args: [
            "--use-angle=metal",
            "--enable-gpu",
            "--ignore-gpu-blocklist",
            // PERF_UNCAPPED=1 removes vsync and the frame-rate cap so frame times show true cost.
            ...(process.env.PERF_UNCAPPED
              ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"]
              : []),
          ],
        },
      },
    },
  ],
  webServer: {
    command: "pnpm --filter @zoatomy/web preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
});
