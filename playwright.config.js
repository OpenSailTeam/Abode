// Storefront regression tests. See AGENTS.md → "Testing before promotion".
//   npm run test:e2e:dev    dev theme preview on the live store (run before dev → main)
//   npm run test:e2e:live   published theme (baseline)
//   npm run test:e2e:local  `shopify theme dev` on 127.0.0.1:9292
const { defineConfig, devices } = require('@playwright/test');
const { loadSignatures } = require('./scripts/shopify-web-bot-auth');

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'https://abodefurnishings.ca';
const signed = loadSignatures().size > 0;
if (signed && (process.env.PWDEBUG || process.env.DEBUG?.trim())) {
  throw new Error('Web Bot Auth: disable Playwright debug logging while signatures are configured.');
}

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // One worker: the live store rate-limits bursts, and tests share nothing but the store.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
    screenshot: 'only-on-failure',
    // Traces would record request headers, including signatures.
    trace: signed ? 'off' : 'retain-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec/ },
  ],
});
