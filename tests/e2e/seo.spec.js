// SEO guards for snippets/seo-robots.liquid and snippets/structured-data.liquid.
// The tracking-param case depends on content_for_header "pageurl" (see AGENTS.md).
const { test, expect, visit } = require('./fixtures');

const robots = async (page) => {
  const meta = page.locator('meta[name="robots"]');
  return (await meta.count()) ? meta.first().getAttribute('content') : null;
};

const NOINDEX = [
  ['tracking params', '/products/delta-mirror?_pos=1&_fid=abc&_ss=c'],
  ['recommendation params', '/products/delta-mirror?pr_prod_strat=e5&pr_rec_id=1'],
  ['sort', '/collections/dining-room?sort_by=price-ascending'],
  ['filter', '/collections/all?filter.p.product_type=Bookcases'],
];

for (const [label, url] of NOINDEX) {
  test(`noindex: ${label}`, async ({ page }) => {
    await visit(page, url);
    expect(await robots(page)).toBe('noindex, follow');
  });
}

test('clean product page is indexable with a canonical and one valid Product schema', async ({ page }) => {
  await visit(page, '/products/delta-mirror');
  expect(await robots(page)).toBeNull();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://abodefurnishings.ca/products/delta-mirror');

  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const parsed = blocks.map((b) => JSON.parse(b)); // throws on invalid JSON
  const products = parsed.filter((b) => b['@type'] === 'Product');
  expect(products).toHaveLength(1);
  const [p] = products;
  expect(p.brand['@type']).toBe('Brand');
  expect(p.description).not.toMatch(/</);
  expect(p.offers.priceValidUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(p.offers.itemCondition).toBe('https://schema.org/NewCondition');
});

test('clean collection page is indexable', async ({ page }) => {
  await visit(page, '/collections/dining-room');
  expect(await robots(page)).toBeNull();
});

// Products that only appear on later pages need followed links from an indexable page.
test('paginated collection page is indexable with its own canonical', async ({ page }) => {
  await visit(page, '/collections/dining-room?page=2');
  expect(await robots(page)).toBeNull();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/collections\/dining-room\?page=2$/);
});

test('store schema: FurnitureStore with the properties the SEO plan requires', async ({ page }) => {
  await visit(page, '/');
  const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((b) => JSON.parse(b));
  const stores = blocks.filter((b) => b['@type'] === 'FurnitureStore');
  expect(stores).toHaveLength(1);
  const [s] = stores;
  for (const key of ['areaServed', 'email', 'logo', 'description', 'sameAs', 'hasOfferCatalog', 'address', 'telephone']) {
    expect(s[key], key).toBeTruthy();
  }
  expect(s.address.postalCode).toBe('S7K 2E2');
  expect(s.hasOfferCatalog.itemListElement.length).toBeGreaterThan(0);
  expect(blocks.filter((b) => b['@type'] === 'LocalBusiness')).toHaveLength(0); // replaced, not duplicated
});

test('collection page: CollectionPage schema lists the products on the page', async ({ page }) => {
  await visit(page, '/collections/dining-room');
  const blocks = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((b) => JSON.parse(b));
  const [cp] = blocks.filter((b) => b['@type'] === 'CollectionPage');
  expect(cp).toBeTruthy();
  expect(cp.url).toBe('https://abodefurnishings.ca/collections/dining-room');
  const items = cp.mainEntity.itemListElement;
  expect(cp.mainEntity['@type']).toBe('ItemList');
  expect(items.length).toBe(await page.locator('.productgrid--items .productitem').count());
  expect(items[0]).toMatchObject({ '@type': 'ListItem', position: 1 });
});
