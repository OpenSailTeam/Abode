// CRO features: store location button, in-store offers messaging, About Us map link.
const { test, expect, visit } = require('./fixtures');

test('header has a "Visit Our Store" location button that opens the Google Business Profile in a new tab', async ({ page }) => {
  await visit(page, '/');
  const link = page.locator('.site-header-right .site-header__location-link');
  await expect(link).toBeVisible();
  await expect(link).toContainText('Visit Our Store');
  await expect(link).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\?cid=\d+$/); // Maps listing (Business Profile)
  await expect(link).toHaveAttribute('target', '_blank');
  // Login stays icon-only: the old visible text link is gone; the label is screen-reader only.
  await expect(page.locator('.site-header_account-link-text')).toHaveCount(0);
});

test('announcement bar: in-store offers message with a visible link to the store on Google Maps', async ({ page }) => {
  await visit(page, '/');
  const bar = page.locator('.announcement-bar .announcement-bar-text');
  await expect(bar).toContainText('Online offers are valid in-store too');
  const cta = bar.locator('.announcement-bar__cta');
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\?cid=\d+$/);
  await expect(cta).toHaveAttribute('target', '_blank');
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
      await expect(note).toContainText('Sale price valid online and in-store.');
      await expect(note.locator('a')).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\?cid=\d+$/);
      await expect(note.locator('a')).toHaveAttribute('target', '_blank');
      checkedSale = true;
      break;
    }
  }
  expect(checkedSale, 'found a sale product in In Stock').toBe(true);
});

for (const path of ['/pages/about-us', '/pages/contact', '/products/kenova-solid-top-dining-table']) {
test(`visit card on ${path}: embedded map of the business, hours with open status, phone, directions and listing buttons`, async ({ page }) => {
  await visit(page, path);
  const map = page.locator('.pxs-map-embed');
  await expect(map).toBeAttached();
  await expect(map).toHaveAttribute('src', /maps\.google\.com\/maps\?q=Abode\+Crafted\+Wood\+Furnishings.*output=embed/);

  // Visit card: address, hours with a live open/closed badge, tappable phone.
  const card = page.locator('.visit-card');
  await expect(card).toBeVisible();
  await expect(card.locator('.visit-card__row')).toHaveCount(3);
  await expect(card.locator('[data-visit-status]')).toHaveText(/^(Open now · Closes|Closed · Opens) /);
  await expect(card.locator('.visit-card__phone')).toHaveAttribute('href', /^tel:\+1\d{10}$/);

  const directions = page.locator('.visit-card__button, .pxs-map-card-button').filter({ hasText: 'Get directions' });
  await expect(directions).toBeVisible();
  await expect(directions).toHaveAttribute('href', /google\.com\/maps\/dir\/\?api=1&destination=Abode/);
  await expect(directions).toHaveAttribute('target', '_blank');

  const listing = page.locator('.visit-card__button, .pxs-map-card-button').filter({ hasText: 'View on Google Maps' });
  await expect(listing).toBeVisible();
  await expect(listing).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\?cid=\d+$/);
  await expect(listing).toHaveAttribute('target', '_blank');
});
}
