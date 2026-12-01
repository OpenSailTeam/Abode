// Shopify Web Bot Auth (crawler access signatures) for Playwright runs against
// the live storefront. Adapted from the AirMagDelete repo for Abode's single
// domain. Values come from the gitignored .env.shopify-web-bot-auth and are
// never logged. See AGENTS.md → "Automated requests to the live store".
const fs = require('node:fs');
const path = require('node:path');

const defaultFile = path.resolve(__dirname, '..', '.env.shopify-web-bot-auth');
const SIGNED_ORIGIN = 'https://abodefurnishings.ca';

function parseSignatures(source, now = Math.floor(Date.now() / 1000)) {
  const values = {};
  for (const line of source.split(/\r?\n/)) {
    const match = line.trim().match(/^(SHOPIFY_WBA_SIGNATURE(?:_INPUT|_AGENT)?)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.length >= 2 && ['"', "'"].includes(value[0]) && value.at(-1) === value[0]) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  const signatures = new Map();
  const input = values.SHOPIFY_WBA_SIGNATURE_INPUT;
  const signature = values.SHOPIFY_WBA_SIGNATURE;
  const agent = values.SHOPIFY_WBA_SIGNATURE_AGENT;
  if (!input && !signature) return signatures; // unsigned
  if (!input || !signature || agent !== '"https://shopify.com"' ||
      !input.includes('"@authority"') || !input.includes('"signature-agent"') ||
      !input.includes('tag="web-bot-auth"') || /[\r\n]/.test(input + signature + agent)) {
    throw new Error('Web Bot Auth: incomplete or malformed values in .env.shopify-web-bot-auth.');
  }
  const expires = Number(input.match(/;\s*expires=(\d+)/)?.[1]);
  if (!expires || expires <= now) {
    throw new Error('Web Bot Auth: missing expiry or expired signature. Create a replacement in Shopify (Online Store → Preferences → Crawler access).');
  }
  signatures.set(SIGNED_ORIGIN, { 'signature-input': input, signature, 'signature-agent': agent });
  return signatures;
}

function loadSignatures(file = process.env.SHOPIFY_WBA_FILE || defaultFile) {
  if (!fs.existsSync(file)) return new Map();
  return parseSignatures(fs.readFileSync(file, 'utf8'));
}

// Only the exact HTTPS origin is signed; never checkout, account, admin, or auth paths.
function headersForUrl(value, signatures) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname).replace(/\/{2,}/g, '/'); }
  catch { return null; }
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:checkouts?|admin|account|customer_authentication|shopify_pay)(?:\/|$)/i.test(pathname)) return null;
  return signatures.get(url.origin) || null;
}

// CDP request interception: headers are chosen per request (and per redirect hop),
// so a redirect target can never inherit the signature.
async function installWebBotAuth(page, signatures = loadSignatures()) {
  const stats = { signedRequests: 0, networkFailures: 0, securityResponses: 0 };
  if (!signatures.size) return { summary: () => ({ enabled: false, ...stats }), dispose: async () => {} };
  let session;
  try { session = await page.context().newCDPSession(page); }
  catch { throw new Error('Web Bot Auth requires a Chromium page.'); }
  const handler = async ({ requestId, request }) => {
    const signature = headersForUrl(request.url, signatures);
    const headers = Object.entries(request.headers)
      .filter(([name]) => !['signature', 'signature-input', 'signature-agent'].includes(name.toLowerCase()))
      .map(([name, value]) => ({ name, value: String(value) }));
    if (signature) {
      stats.signedRequests++;
      headers.push(...Object.entries(signature).map(([name, value]) => ({ name, value })));
    }
    try { await session.send('Fetch.continueRequest', { requestId, headers }); }
    catch {
      // Protocol errors may contain headers. Never expose them to reporters.
      if (signature) stats.networkFailures++;
      await session.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    }
  };
  const responseHandler = async (response) => {
    if (!headersForUrl(response.url(), signatures)) return;
    if ([403, 429, 430].includes(response.status()) ||
        await response.headerValue('cf-mitigated').catch(() => null) === 'challenge') stats.securityResponses++;
  };
  session.on('Fetch.requestPaused', handler);
  page.on('response', responseHandler);
  await session.send('Network.setBypassServiceWorker', { bypass: true });
  await session.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  return {
    summary: () => ({ enabled: true, ...stats }),
    dispose: async () => {
      page.off('response', responseHandler);
      await session.send('Fetch.disable').catch(() => {});
      session.off('Fetch.requestPaused', handler);
      await session.detach().catch(() => {});
    },
  };
}

module.exports = { parseSignatures, loadSignatures, headersForUrl, installWebBotAuth, SIGNED_ORIGIN };
