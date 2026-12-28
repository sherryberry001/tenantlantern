import { defineConfig } from '@playwright/test';

const PORT = 3205, external = process.env.E2E_BASE_URL; // set it to test a container or another running demo
/* Tests run in parallel. The workflow test changes one demo tenant and the tool tests another, each its own part. The reset test runs last, on its own. */
export default defineConfig({
  testDir: 'tests/e2e', outputDir: 'test-results', fullyParallel: true, workers: 4, timeout: 40_000, expect: { timeout: 8000 }, forbidOnly: !!process.env.CI, retries: 0, reporter: [['list']],
  use: { actionTimeout: 8000, baseURL: external ?? `http://localhost:${PORT}`, trace: 'retain-on-failure', reducedMotion: 'reduce', viewport: { width: 1360, height: 900 } },
  projects: [{ name: 'main', testIgnore: /reset/ }, ...(external ? [] : [{ name: 'reset', testMatch: /reset/, dependencies: ['main'] }])],
  webServer: external ? undefined : { command: 'npm run start', url: `http://localhost:${PORT}/api/health`, reuseExistingServer: false, env: { PORT: String(PORT), GUARDIAN_BASE_URL: `http://localhost:${PORT}`, GUARDIAN_DATA_DIR: `${process.env.TMPDIR ?? '/tmp'}/guardian-e2e-${Date.now()}` } },
});
