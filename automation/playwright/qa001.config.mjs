import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'qa001-search.spec.mjs',
  workers: 1,
  retries: 0,
  timeout: 30000,
  expect: { timeout: 7000 },
  reporter: [['list'], ['json', { outputFile: 'test-results/qa001.json' }]],
  outputDir: 'test-results/qa001-artifacts',
  use: {
    baseURL: 'http://localhost:31873',
    channel: process.env.ZIMDUGO_QA_BROWSER_CHANNEL || 'msedge',
    locale: 'ko-KR',
    permissions: ['geolocation'],
    geolocation: { latitude: 37.49, longitude: 127.02 },
    serviceWorkers: 'block',
    viewport: { width: 430, height: 812 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
