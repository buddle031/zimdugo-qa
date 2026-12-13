import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const resultDirectory = process.env.ZIMDUGO_QA_RESULT_DIRECTORY ?? 'test-results';

export default defineConfig({
  testDir: '.',
  testMatch: 'provider-smoke.spec.mjs',
  workers: 1,
  timeout: 20000,
  outputDir: resolve(resultDirectory, 'provider-smoke-artifacts'),
  reporter: [['list'], ['junit', { outputFile: resolve(resultDirectory, 'provider-smoke.xml') }]],
  use: {
    baseURL: 'http://localhost:18279',
    browserName: 'chromium',
    channel: process.env.ZIMDUGO_QA_BROWSER_CHANNEL || undefined,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node local-oauth-provider.mjs',
    url: 'http://localhost:18279/health',
    env: { ZIMDUGO_QA_OAUTH_PORT: '18279', ZIMDUGO_QA_BACKEND_PORT: '18149' },
    reuseExistingServer: false,
  },
});
