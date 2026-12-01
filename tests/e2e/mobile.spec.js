// Mobile layout: menu toggle, navigation and search (runs in the "mobile" project).
const { test, expect, visit } = require('./fixtures');

test('mobile menu opens, expands Furniture and navigates to a collection', async ({ page }) => {
  await visit(page, '/');
  const toggle = page.locator('button.site-header-menu-toggle[data-menu-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();

  // "Furniture" is a parent item: tapping it expands the submenu rather than navigating.
  const nav = page.locator('.site-mobile-nav, .mobile-nav-panel').first();
  await nav.getByText('Furniture', { exact: true }).first().click();
  const child = nav.getByRole('link', { name: 'Dining Room', exact: true });
  await expect(child).toBeVisible();
  await Promise.all([page.waitForURL(/\/collections\/dining-room/), child.click()]);
  await page.expectTheme();
  await expect(page.locator('.productgrid--items .productitem').first()).toBeVisible();
  expect(page.pageErrors).toEqual([]);
});

test('mobile menu direct link (In Stock) navigates', async ({ page }) => {
  await visit(page, '/');
  await page.locator('button.site-header-menu-toggle[data-menu-toggle]').click();
  const link = page.locator('.site-mobile-nav, .mobile-nav-panel').first().getByRole('link', { name: 'In Stock', exact: true });
  await expect(link).toBeVisible();
  await Promise.all([page.waitForURL(/\/collections\/in-stock/), link.click()]);
  await expect(page.locator('.productgrid--items .productitem').first()).toBeVisible();
});

test('mobile search returns results', async ({ page }) => {
  await visit(page, '/');
  const input = page.locator('form[data-live-search-form] input[name=q]:visible').first();
  await input.fill('chair');
  await Promise.all([page.waitForURL(/\/search\?.*q=chair/), input.press('Enter')]);
  await expect(page.locator('.productitem').first()).toBeVisible();
});

test('mobile header has a "Visit Our Store" pin next to the cart', async ({ page }) => {
  await visit(page, '/');
  const pin = page.locator('.site-header-location-mobile');
  await expect(pin).toBeVisible();
  await expect(pin).toHaveAttribute('aria-label', /Visit Our Store/);
  await expect(pin).toHaveAttribute('target', '_blank');
  await expect(pin).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\?cid=\d+$/);
});
