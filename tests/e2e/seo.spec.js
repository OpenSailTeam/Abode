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
  ['pagination', '/collections/dining-room?page=2'],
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
