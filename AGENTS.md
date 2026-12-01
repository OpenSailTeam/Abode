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
