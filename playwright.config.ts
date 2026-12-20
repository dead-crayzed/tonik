import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const port = process.env.TONIK_E2E_PORT || '32781';
const baseURL = 'http://127.0.0.1:' + port;
const executablePath =
  process.env.CHROMIUM_PATH ||
  (!process.env.CI && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  fullyParallel: false,
  timeout: 45000,
  expect: { timeout: 6500 },
  use: {
    actionTimeout: 7500,
    baseURL,
    launchOptions: { executablePath },
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node tests/e2e/server.mjs',
    url: baseURL + '/api/health',
    timeout: 90000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});
