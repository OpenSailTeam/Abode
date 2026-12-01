// Old broken URLs: doubled collection paths (theme-side recovery on the 404 page)
// and a spot check of Shopify URL redirects imported from the SEO sheet.
const { test, expect } = require('./fixtures');

test('doubled /collections//collections/ URL lands on the corrected URL with its filters', async ({ page }) => {
  await page.goto('/collections//collections/all?filter.p.product_type=Bookcases&view=view-48');
  await page.waitForURL((url) => url.pathname === '/collections/all');
  await page.expectTheme();
  expect(new URL(page.url()).search).toBe('?filter.p.product_type=Bookcases&view=view-48');
  await expect(page.locator('.productgrid--items .productitem').first()).toBeVisible();
});

test('an ordinary 404 is not redirected', async ({ page }) => {
  const response = await page.goto('/collections/not-a-real-collection-xyz');
  expect(response.status()).toBe(404);
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).pathname).toBe('/collections/not-a-real-collection-xyz');
});

// Shopify admin URL redirects (Content → Menus → URL Redirects). Spot check only;
// `node scripts/check-redirects.js <csv> --post` checks the full list.
for (const [from, to] of [
  ['/products/lotus-beds', '/products/lotus-brushwork-wheat-bedroom-set'],
  ['/collections/all-products/products/farmhouse-buffet', '/collections/dining-room'],
]) {
  test(`admin redirect: ${from} → ${to}`, async ({ page }) => {
    const response = await page.request.get(from, { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(new URL(response.headers().location, 'https://abodefurnishings.ca').pathname).toBe(to);
  });
}
