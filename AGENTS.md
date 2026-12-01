# Abode theme — notes for agents

Shopify theme for abodefurnishings.ca (store: `abode-furnishings-co`). Run it locally
against the live store with `npm run theme:dev` (or the `theme-dev` config in
`.claude/launch.json`). The first page load after starting can show default settings
(a teal header) until the file sync finishes — wait for "Preview your theme", then reload.

## Automated requests to the live store

Shopify rate-limits and bot-blocks plain `curl` (HTTP 429). Sign storefront automation with
Shopify Web Bot Auth (crawler access signatures), using the same convention as the
AirMagDelete repo:

- Values live in `.env.shopify-web-bot-auth` at the repo root (`SHOPIFY_WBA_SIGNATURE_INPUT`,
  `SHOPIFY_WBA_SIGNATURE`, `SHOPIFY_WBA_SIGNATURE_AGENT`). It's covered by `.env.*` in
  `.gitignore` and `.shopifyignore`; keep it at `0600`. Never print, log, commit or upload the
  values, and never paste them into chat, reports or PRs. Read only variable names if you
  need to inspect it.
- Create the signature in Shopify admin → Online Store → Preferences → Crawler access, for
  `abodefurnishings.ca`. Shopify doesn't renew signatures; replace before expiry.
- Sign only requests to exactly `https://abodefurnishings.ca` — never localhost, other hosts,
  or checkout/account/admin — and don't follow redirects with the headers attached.
  `scripts/seo-check.sh` does all of this and refuses malformed or expired values.
- Empty values mean unsigned requests (expect occasional 429s against the live site).

## Branches and testing before promotion

Feature branches → PR into `dev` (published to the dev theme, ID `168278065407`, preview at
https://abodefurnishings.ca/?preview_theme_id=168278065407) → PR `dev` → `main`.

**Before every `dev` → `main` promotion, run the storefront regression suite against the dev
theme, and write new tests when a change touches behaviour the suite doesn't cover.**

- `npm run test:e2e:dev` — dev theme preview on the live store (the gate for promotion)
- `npm run test:e2e:live` — published theme, as a baseline: a failure that also happens
  here is pre-existing, not caused by the change
- `npm run test:e2e:local` — `shopify theme dev` on 127.0.0.1:9292

While iterating, run only the spec(s) covering what changed (e.g.
`npm run test:e2e:local -- tests/e2e/cro.spec.js`; plain `npx playwright test` defaults
to the live site); the full suite is the promotion gate.

Playwright tests live in `tests/e2e/` (one worker; the live store rate-limits). They cover
navigation (desktop + mobile menu), collection browsing and pagination, search, sort,
filters, product pages (order-only vs purchasable), add to cart → cart → remove, and the
SEO tags. The fixture asserts each page rendered with the preview theme, signs requests
with Web Bot Auth when configured (traces are off then), and fails on uncaught JS errors.
Known pre-existing JS errors are listed in `tests/e2e/fixtures.js` — fix them and remove
the entry rather than adding to the list casually. Only `instock`/`clearance`-tagged
products are purchasable; the cart test cleans up after itself and never goes to checkout.

## URL redirects

Shopify admin URL redirects only fire for paths that 404, and can't match paths containing
`//`. Check a redirects CSV with `node scripts/check-redirects.js <file.csv> --pre` before
importing (each "from" should 404, each "to" should load) and `--post` after (each "from"
should 301 to its "to"). Old doubled `/collections//collections/…` URLs are recovered on the
404 page by `snippets/doubled-path-redirect.liquid` instead.

## Recurring checks

### SEO noindex relies on an unsupported Shopify detail — check for a silent break

`layout/theme.liquid` pulls the request URL out of the `"pageurl"` field inside
`content_for_header`, because Liquid can't read the query string. `snippets/seo-robots.liquid`
uses it to add `noindex, follow` to URLs with tracking parameters (`_pos`, `_fid`, `_ss`,
`pr_rec_*`, …). Shopify doesn't document or guarantee that field. If it changes, nothing
errors: tracking-parameter URLs quietly lose `noindex`. Filters, sort, pagination and `view`
are also detected through Liquid objects, and canonical tags still apply, so the damage
is limited — but it should be caught.

**When to check:** at the start of any SEO or `layout/theme.liquid` work, after
notable Shopify platform changes, or whenever the date below is more than ~1 month old.

**How:** `npm run seo:check` (live site) or `npm run seo:check -- http://127.0.0.1:9292`
(local dev). Every line should say `ok`. After a passing run, update the date below
in the same change as your other work.

- Last verified: 2026-12-01 (local theme dev against the live store)

If it fails: look at the raw `content_for_header` output on a product page for the new
location or format of the page URL and update the extraction in `layout/theme.liquid`. If
it's gone entirely, fall back to canonical-only and tell the user.
