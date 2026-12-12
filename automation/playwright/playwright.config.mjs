import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'account-switch.spec.mjs',
  timeout: 90000,
  expect: { timeout: 12000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/account-switch.json' }]],
  outputDir: 'test-results/artifacts',
  use: {
    ...devices['Pixel 7'],
    channel: 'msedge',
    baseURL: 'http://localhost:3000',
    locale: 'ko-KR',
    screenshot: 'only-on-failure',
    video: 'off',
    trace: 'off',
  },
  webServer: {
    command: 'node local-oauth-provider.mjs',
    cwd: import.meta.dirname,
    url: 'http://127.0.0.1:18249/health',
    reuseExistingServer: process.env.ZIMDUGO_QA_REUSE_LOCAL_OAUTH === "1",
  },
});
