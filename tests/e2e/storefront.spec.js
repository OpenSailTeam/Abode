// Core storefront smoke tests: navigation, browsing, search, filters/sort,
// product pages, add to cart and cart. Run before every dev → main promotion.
const { test, expect, visit } = require('./fixtures');

test.describe('navigation', () => {
  test('home page renders header, nav, content and footer without JS errors', async ({ page }) => {
    await visit(page, '/');
    await expect(page.locator('a.site-logo')).toBeVisible();
    await expect(page.locator('form[data-live-search-form] input[name=q]').first()).toBeVisible();
    await expect(page.locator('a.site-header-cart--button')).toBeVisible();
    await expect(page.locator('.site-navigation')).toBeVisible();
    await expect(page.locator('main, #site-main').first()).not.toBeEmpty();
    await expect(page.locator('footer a').first()).toBeAttached();
    expect(page.pageErrors).toEqual([]);
  });

  test('every top-level nav link loads', async ({ page }) => {
    await visit(page, '/');
    const hrefs = await page.locator('.site-navigation .navmenu-depth-1 > li > a').evaluateAll(
      (links) => [...new Set(links.map((a) => a.getAttribute('href')).filter((h) => h && h.startsWith('/')))],
    );
    expect(hrefs.length).toBeGreaterThanOrEqual(5);
    for (const href of hrefs) {
      await visit(page, href);
      await expect(page.locator('a.site-logo'), `header on ${href}`).toBeVisible();
    }
  });

  test('Furniture dropdown opens and its links lead to collections with products', async ({ page }) => {
    await visit(page, '/');
    const summary = page.locator('.site-navigation .navmenu-depth-1 > li > details > summary').first();
    await summary.click();
    const child = page.locator('.site-navigation .navmenu-depth-1 > li > details[open] a[href^="/collections/"]').first();
    await expect(child).toBeVisible();
    const href = await child.getAttribute('href');
    await Promise.all([page.waitForURL((url) => url.pathname.startsWith('/collections/')), child.click()]);
    await page.expectTheme();
    await expect(page.locator('.productgrid--items .productitem').first(), `products on ${href}`).toBeVisible();
  });
});

test.describe('browsing', () => {
  test('collection lists products with H3 titles and paginates', async ({ page }) => {
    await visit(page, '/collections/dining-room');
    const items = page.locator('.productgrid--items .productitem');
    await expect(items.first()).toBeVisible();
    expect(await items.count()).toBeGreaterThan(1);
    expect(await page.locator('h2.productitem--title').count()).toBe(0);
    expect(await page.locator('h3.productitem--title').count()).toBeGreaterThan(1);

    const firstTitle = await page.locator('.productitem--title').first().innerText();
    const next = page.locator('.pagination a[href*="page=2"]').first();
    if (await next.count()) {
      await Promise.all([page.waitForURL(/page=2/), next.click()]);
      await page.expectTheme();
      await expect(items.first()).toBeVisible();
      expect(await page.locator('.productitem--title').first().innerText()).not.toBe(firstTitle);
    }
    expect(page.pageErrors).toEqual([]);
  });

  test('product card links open the product page', async ({ page }) => {
    await visit(page, '/collections/living-room');
    const link = page.locator('.productitem--title a').first();
    await Promise.all([page.waitForURL(/\/products\//), link.click()]);
    await page.expectTheme();
    await expect(page.locator('h1.product-title')).toBeVisible();
  });
});

test.describe('search, filters and sort', () => {
  test('header search returns results', async ({ page }) => {
    await visit(page, '/');
    const input = page.locator('form[data-live-search-form] input[name=q]').first();
    await input.fill('table');
    await Promise.all([page.waitForURL(/\/search\?.*q=table/), input.press('Enter')]);
    await page.expectTheme();
    await expect(page.locator('.productgrid--items .productitem, .productitem').first()).toBeVisible();
    expect(page.pageErrors).toEqual([]);
  });

  test('sort changes the URL and keeps products listed', async ({ page }) => {
    await visit(page, '/collections/in-stock');
    const sort = page.locator('select[data-productgrid-trigger-sort]').first();
    await expect(sort).toBeAttached();
    await Promise.all([
      page.waitForURL(/sort_by=price-ascending/),
      sort.selectOption('price-ascending'),
    ]);
    await page.expectTheme();
    await expect(page.locator('.productgrid--items .productitem').first()).toBeVisible();
  });

  test('category filter narrows the collection', async ({ page }) => {
    await visit(page, '/collections/in-stock');
    const before = await page.locator('.productgrid--items .productitem').count();
    const filter = page.locator('a[href*="filter.p."]').first();
    await expect(filter).toBeAttached();
    const href = await filter.getAttribute('href');
    await visit(page, href); // filters are plain links; visit directly to avoid accordion state
    expect(page.url()).toContain('filter.p.');
    const after = await page.locator('.productgrid--items .productitem').count();
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThanOrEqual(before);
  });

  test('price filter applies via URL', async ({ page }) => {
    await visit(page, '/collections/in-stock?filter.v.price.gte=100&filter.v.price.lte=100000');
    await expect(page.locator('.productgrid--items .productitem').first()).toBeVisible();
  });
});

test.describe('product pages', () => {
  test('order-only product shows inquiry notice and no add-to-cart', async ({ page }) => {
    await visit(page, '/products/kenova-solid-top-dining-table');
    await expect(page.locator('h1.product-title')).toBeVisible();
    await expect(page.locator('.product-contact-notice')).toBeVisible();
    await expect(page.locator('[data-product-atc]')).toHaveCount(0);
    expect(page.pageErrors).toEqual([]);
  });
});

test.describe('cart', () => {
  test('add an in-stock product to cart, see it in the cart, then remove it', async ({ page }) => {
    // Find a purchasable product from In Stock (only instock/clearance items have add-to-cart).
    await visit(page, '/collections/in-stock');
    const hrefs = (await page.locator('.productitem--title a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).slice(0, 8);
    let added = null;
    for (const href of hrefs) {
      await visit(page, href);
      const atc = page.locator('form[action*="/cart/add"] [data-product-atc]').first();
      if (!(await atc.count()) || (await atc.isDisabled())) continue;
      const title = (await page.locator('h1.product-title').innerText()).trim();
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/cart/add') && r.request().method() === 'POST'),
        atc.click(),
      ]);
      expect(response.status(), 'cart/add status').toBeLessThan(400);
      added = title;
      break;
    }
    expect(added, 'found an in-stock product with an enabled add-to-cart button').not.toBeNull();

    // The theme keeps the count in the data attribute (rendered via CSS), not as text.
    await expect(page.locator('[data-header-cart-count]').first()).toHaveAttribute('data-header-cart-count', /^[1-9]\d*$/);

    await visit(page, '/cart');
    const item = page.locator('.cart-item').first();
    await expect(item).toBeVisible();
    await expect(page.locator('.cart-item').filter({ hasText: added })).toHaveCount(1);

    // Clean up: remove the line so the session cart is empty again.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/cart/change')),
      page.locator('[data-cartitem-remove]').first().click(),
    ]);
    await expect(page.locator('.cart-item')).toHaveCount(0);
    expect(page.pageErrors).toEqual([]);
  });
});
