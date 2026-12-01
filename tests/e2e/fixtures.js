// Shared fixture for storefront tests:
// - signs requests to abodefurnishings.ca with Web Bot Auth (if configured)
// - when PREVIEW_THEME_ID is set, opens that theme's preview first and asserts
//   every page actually rendered with it (so we never silently test the live theme)
// - collects uncaught page errors so each test can assert there were none
const base = require('@playwright/test');
const { installWebBotAuth } = require('../../scripts/shopify-web-bot-auth');

const PREVIEW_THEME_ID = process.env.PREVIEW_THEME_ID || '';

// Third-party scripts we don't own; their errors shouldn't fail theme tests.
const IGNORED_ERROR_SOURCES = /(googletagmanager|google-analytics|facebook|clarity\.ms|shopifycloud\/(?:shopify-cookie|perf-kit)|hotjar|klaviyo|doubleclick)/i;

// Errors that already happen on the published theme. Each is a real bug to fix,
// but must not mask new regressions. Remove the entry once it's fixed.
const KNOWN_PREEXISTING_ERRORS = [
  // Homepage shoppable section: DynamicShoppableImage (assets/empire.js.liquid) assumes a
  // hotspot modal exists and crashes when [data-hotspot-modal-id] is missing. Seen live 2026-12-01.
  /Cannot read properties of null \(reading 'querySelector'\) \(at new DynamicShoppableImage/,
];

const test = base.test.extend({
  page: async ({ page, baseURL }, use) => {
    const wba = await installWebBotAuth(page);
    const pageErrors = [];
    const knownErrors = new Set();
    page.on('pageerror', (err) => {
      if (IGNORED_ERROR_SOURCES.test(err.stack || '')) return;
      const frame = (err.stack || '').split('\n').find((l) => /^\s+at /.test(l))?.trim().replace(/\?v=\d+/, '') || 'unknown source';
      const entry = `${err.message} (${frame})`;
      if (KNOWN_PREEXISTING_ERRORS.some((re) => re.test(entry))) {
        knownErrors.add(entry);
        return;
      }
      pageErrors.push(entry);
    });
    page.pageErrors = pageErrors;

    if (PREVIEW_THEME_ID) {
      // pb=0 hides Shopify's preview bar iframe so it can't cover the page.
      await page.goto(`/?preview_theme_id=${PREVIEW_THEME_ID}&pb=0&_fd=0`);
      await expectTheme(page);
      pageErrors.length = 0; // errors from the preview bootstrap page belong to no test
    }
    page.expectTheme = () => expectTheme(page);

    await use(page);

    for (const e of knownErrors) console.warn(`Known pre-existing error (see fixtures.js): ${e}`);
    const stats = wba.summary();
    if (stats.enabled && stats.securityResponses > 0) {
      console.warn(`Web Bot Auth: ${stats.securityResponses} blocked/challenged response(s) during this test.`);
    }
    await wba.dispose();
  },
});

async function expectTheme(page) {
  if (!PREVIEW_THEME_ID) return;
  const id = await page.evaluate(() => window.Shopify?.theme?.id);
  base.expect(String(id), 'page should render with the preview theme').toBe(PREVIEW_THEME_ID);
}

// goto that fails loudly on non-2xx (Shopify returns 404/429/403 pages with HTML).
async function visit(page, url) {
  const response = await page.goto(url);
  base.expect(response, `no response for ${url}`).not.toBeNull();
  base.expect(response.status(), `HTTP status for ${url}`).toBeLessThan(400);
  await page.expectTheme();
  return response;
}

module.exports = { test, expect: base.expect, visit, PREVIEW_THEME_ID };
