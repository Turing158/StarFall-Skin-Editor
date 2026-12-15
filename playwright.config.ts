import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  projects: [
    { name: 'editor', testMatch: 'editor.spec.ts' },
    { name: 'preview', testMatch: 'preview.spec.ts' },
    { name: 'split', testMatch: 'split.spec.ts', use: { hasTouch: true } },
    { name: 'brushes', testMatch: 'brushes.spec.ts', use: { hasTouch: true } },
    { name: 'showcase', testMatch: 'showcase.spec.ts' },
    { name: 'responsive', testMatch: 'responsive.spec.ts', use: { hasTouch: true } },
    { name: 'touch', testMatch: 'touch.spec.ts', use: { hasTouch: true } },
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1440, height: 1080 },
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      // Keep WebGL on SwiftShader and composite the UI on the CPU to limit GPU-process memory.
      args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
});
