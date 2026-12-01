#!/usr/bin/env node
// Checks a Shopify redirects CSV ("Redirect from,Redirect to") against the live store.
//
//   node scripts/check-redirects.js <file.csv> --pre    before import:
//       every "from" should 404 today (Shopify only redirects paths that 404)
//       and every "to" should return 200.
//   node scripts/check-redirects.js <file.csv> --post   after import:
//       every "from" should 301 to its "to".
//   --sample N   check only N evenly spaced rows (spot test)
//
// Requests are signed with Shopify Web Bot Auth when .env.shopify-web-bot-auth is
// filled in (see AGENTS.md); values are never printed. Requests are paced and
// retried on 429 so the store doesn't block the run.
const fs = require('node:fs');
const { loadSignatures, headersForUrl, SIGNED_ORIGIN } = require('./shopify-web-bot-auth');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const mode = args.includes('--post') ? 'post' : args.includes('--pre') ? 'pre' : null;
const sampleIdx = args.indexOf('--sample');
const sample = sampleIdx >= 0 ? Number(args[sampleIdx + 1]) : 0;
if (!file || !mode) {
  console.error('Usage: node scripts/check-redirects.js <file.csv> --pre|--post [--sample N]');
  process.exit(2);
}

const signatures = loadSignatures();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    rows.push(cells.map((c) => c.trim()));
  }
  return rows.slice(1).filter((r) => r[0] && r[1]); // drop header
}

async function request(path) {
  const url = new URL(path, SIGNED_ORIGIN).toString();
  const headers = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) redirect-check', ...(headersForUrl(url, signatures) || {}) };
  for (let attempt = 1; attempt <= 5; attempt++) {
    await sleep(1200);
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'manual', headers });
      if (res.status === 429) { await sleep(attempt * 8000); continue; }
      return { status: res.status, location: res.headers.get('location') };
    } catch (e) {
      if (attempt === 5) return { status: 0, location: null, error: e.message };
      await sleep(attempt * 3000);
    }
  }
  return { status: 429, location: null };
}

const pathOf = (loc) => { try { const u = new URL(loc, SIGNED_ORIGIN); return decodeURI(u.pathname) + u.search; } catch { return loc; } };

(async () => {
  let rows = parseCsv(fs.readFileSync(file, 'utf8'));
  if (sample > 0 && sample < rows.length) {
    const step = rows.length / sample;
    rows = Array.from({ length: sample }, (_, i) => rows[Math.floor(i * step)]);
  }
  console.log(`${signatures.size ? 'signed' : 'unsigned'} · ${mode} · ${rows.length} rows`);
  let problems = 0;
  const targetCache = new Map();
  for (const [from, to] of rows) {
    if (mode === 'post') {
      const r = await request(from);
      const ok = [301, 302].includes(r.status) && pathOf(r.location) === to;
      if (!ok) problems++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${from} -> ${r.status} ${r.location ? pathOf(r.location) : ''}${ok ? '' : `  (expected 301 -> ${to})`}`);
    } else {
      const f = await request(from);
      if (!targetCache.has(to)) targetCache.set(to, await request(to));
      const t = targetCache.get(to);
      const fromOk = f.status === 404;
      const toOk = t.status === 200;
      if (!fromOk || !toOk) problems++;
      const notes = [
        fromOk ? '' : `from returns ${f.status}${f.location ? ' -> ' + pathOf(f.location) : ''} (redirect won't fire unless it 404s)`,
        toOk ? '' : `to returns ${t.status}${t.location ? ' -> ' + pathOf(t.location) : ''}`,
      ].filter(Boolean).join('; ');
      console.log(`${fromOk && toOk ? 'ok  ' : 'WARN'} ${from} -> ${to}${notes ? '  [' + notes + ']' : ''}`);
    }
  }
  console.log(`\n${rows.length - problems}/${rows.length} ok`);
  process.exit(problems ? 1 : 0);
})();
