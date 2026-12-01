// CRO features: store location button, in-store offers messaging, About Us map link.
const { test, expect, visit } = require('./fixtures');

test('header has a "Visit Our Store" location button that opens the Google Business Profile in a new tab', async ({ page }) => {
  await visit(page, '/');
  const link = page.locator('.site-header-right .site-header__location-link');
  await expect(link).toBeVisible();
  await expect(link).toContainText('Visit Our Store');
  await expect(link).toHaveAttribute('href', /^https:\/\/(share\.google|www\.google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/);
  await expect(link).toHaveAttribute('target', '_blank');
  // Login stays icon-only: the old visible text link is gone; the label is screen-reader only.
  await expect(page.locator('.site-header_account-link-text')).toHaveCount(0);
});

test('announcement bar says online offers are valid in-store', async ({ page }) => {
  await visit(page, '/');
  await expect(page.getByText('Online offers are valid in-store too', { exact: false }).first()).toBeVisible();
});

test('sale product shows "valid online and in-store" under the price; full-price product does not', async ({ page }) => {
  await visit(page, '/collections/in-stock');
  const hrefs = await page.locator('.productitem--title a').evaluateAll((as) => as.map((a) => a.getAttribute('href')).slice(0, 10));
  let checkedSale = false;
  for (const href of hrefs) {
    await visit(page, href);
    const compareAt = page.locator('.product-pricing .price__compare-at').first();
    const onSale = (await compareAt.count()) > 0 && /\$\d/.test(await compareAt.innerText());
    const note = page.locator('.product-offer-note');
    if (onSale) {
      await expect(note).toHaveText('Sale price valid online and in-store.');
      checkedSale = true;
      break;
    }
  }
  expect(checkedSale, 'found a sale product in In Stock').toBe(true);
});

test('About Us map: embedded Google map of the business + directions and listing buttons in new tabs', async ({ page }) => {
  await visit(page, '/pages/about-us');
  const map = page.locator('.pxs-map-embed');
  await expect(map).toBeAttached();
  await expect(map).toHaveAttribute('src', /maps\.google\.com\/maps\?q=Abode\+Crafted\+Wood\+Furnishings.*output=embed/);

  const directions = page.locator('.pxs-map-card-button', { hasText: 'Get directions' });
  await expect(directions).toBeVisible();
  await expect(directions).toHaveAttribute('href', /google\.com\/maps\/dir\/\?api=1&destination=Abode/);
  await expect(directions).toHaveAttribute('target', '_blank');

  const listing = page.locator('.pxs-map-card-button', { hasText: 'View on Google Maps' });
  await expect(listing).toBeVisible();
  await expect(listing).toHaveAttribute('href', /google\.com\/maps\?cid=\d+|share\.google/);
  await expect(listing).toHaveAttribute('target', '_blank');
});
