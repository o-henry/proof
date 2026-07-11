import { defineConfig, devices } from '@playwright/test';

const isCi = process.env.CI === 'true';

export default defineConfig({
  testDir: './e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  workers: 1,
  reporter: isCi
    ? [['html', { open: 'never' }], ['github']]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    browserName: 'chromium',
    geolocation: { latitude: 0, longitude: 0, accuracy: 5 },
    locale: 'ko-KR',
    permissions: ['geolocation'],
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: [
    {
      command: 'pnpm --filter @nowproof/api dev',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        ENABLE_DEMO_FIXTURES: 'true',
        CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:5173',
        LOG_LEVEL: 'silent',
      },
      reuseExistingServer: !isCi,
      timeout: 30_000,
      url: 'http://127.0.0.1:8787/healthz',
    },
    {
      command: 'pnpm --filter @nowproof/web dev',
      env: {
        ...process.env,
        NODE_ENV: 'development',
        VITE_API_BASE_URL: 'http://127.0.0.1:8787',
      },
      reuseExistingServer: !isCi,
      timeout: 30_000,
      url: 'http://127.0.0.1:5173/',
    },
  ],
});
