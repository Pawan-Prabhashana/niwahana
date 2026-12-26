import { defineConfig, devices } from '@playwright/test';

const url = process.env.E2E_URL ?? 'http://localhost:3000';
const launchOptions = { executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
/** Run against a site that is already up: npm run build && npm start, or docker compose up. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  use: { baseURL: url, trace: 'retain-on-failure', launchOptions, locale: 'en-GB' },
  projects: [{ name: 'computer', use: { ...devices['Desktop Chrome'], launchOptions }, testIgnore: /phone\.spec/ }, { name: 'phone', use: { ...devices['Pixel 7'], launchOptions }, testMatch: /phone\.spec/ }],
});
