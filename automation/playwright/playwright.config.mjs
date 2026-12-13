import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const resultDirectory = process.env.ZIMDUGO_QA_RESULT_DIRECTORY ?? 'test-results';

export default defineConfig({
  testDir: '.',
  testMatch: 'account-switch.spec.mjs',
  timeout: 90000,
  expect: { timeout: 12000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: resolve(resultDirectory, 'account-switch.json') }]],
  outputDir: resolve(resultDirectory, 'account-switch-artifacts'),
  use: {
    ...devices['Pixel 7'],
    channel: 'msedge',
    baseURL: 'http://localhost:' + (process.env.ZIMDUGO_QA_APP_PORT ?? '3000'),
    locale: 'ko-KR',
    screenshot: 'only-on-failure',
    video: 'off',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node local-oauth-provider.mjs',
    cwd: import.meta.dirname,
    url: 'http://127.0.0.1:' + (process.env.ZIMDUGO_QA_OAUTH_PORT ?? '18249') + '/health',
    reuseExistingServer: process.env.ZIMDUGO_QA_REUSE_LOCAL_OAUTH === "1",
  },
});
