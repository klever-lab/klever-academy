import { defineConfig } from '@playwright/test';
import { join } from 'node:path';

const port = Number(process.env.ACADEMY_TEST_PORT || 5175);
const baseURL = `http://127.0.0.1:${port}`;
const dataDirectory = process.env.ACADEMY_TEST_DATA || join(process.cwd(), '.local/playwright');

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node server/index.ts',
    url: `${baseURL}/healthz`,
    env: { ACADEMY_PORT: String(port), ACADEMY_DATA: dataDirectory },
    reuseExistingServer: !process.env.CI,
  },
});
