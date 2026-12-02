#!/usr/bin/env bash
# Checks that the SEO noindex logic in snippets/seo-robots.liquid still works
# on a live (or local) storefront. See AGENTS.md → "Recurring checks".
#
# Usage: scripts/seo-check.sh [base_url]
#   base_url defaults to https://abodefurnishings.ca
#   e.g. scripts/seo-check.sh http://127.0.0.1:9292   (local `shopify theme dev`)
set -euo pipefail

BASE="${1:-https://abodefurnishings.ca}"
PRODUCT="/products/delta-mirror"
COLLECTION="/collections/dining-room"
fail=0

UA="Mozilla/5.0 (X11; Linux x86_64) seo-check"

# --- Shopify Web Bot Auth (crawler access signatures) -------------------------
# Same convention as the AirMagDelete repo: values live in .env.shopify-web-bot-auth
# (gitignored, 0600). Values are never echoed or logged. Requests are signed only
# when BASE is exactly https://abodefurnishings.ca — never localhost or other hosts —
# and signed requests don't follow redirects, because curl would forward the headers
# to the redirect target.
SIGNED_ORIGIN="https://abodefurnishings.ca"
WBA_FILE="${SHOPIFY_WBA_FILE:-$(dirname "$0")/../.env.shopify-web-bot-auth}"
CURL_HEADERS=()

wba_value() { # wba_value <VAR>: value with one pair of matching outer quotes removed
  local line v
  line="$(grep -E "^[[:space:]]*$1=" "$WBA_FILE" | tail -n 1 || true)"
  v="${line#*=}"; v="${v%$'\r'}"
  v="${v#"${v%%[![:space:]]*}"}"; v="${v%"${v##*[![:space:]]}"}"
  if [[ ${#v} -ge 2 && ( "${v:0:1}" == "'" || "${v:0:1}" == '"' ) && "${v: -1}" == "${v:0:1}" ]]; then
    v="${v:1:${#v}-2}"
  fi
  printf '%s' "$v"
}

if [[ "${BASE%/}" == "$SIGNED_ORIGIN" && -r "$WBA_FILE" ]]; then
  wba_input="$(wba_value SHOPIFY_WBA_SIGNATURE_INPUT)"
  wba_sig="$(wba_value SHOPIFY_WBA_SIGNATURE)"
  wba_agent="$(wba_value SHOPIFY_WBA_SIGNATURE_AGENT)"
  if [[ -n "$wba_input" || -n "$wba_sig" ]]; then
    if [[ -z "$wba_input" || -z "$wba_sig" || "$wba_agent" != '"https://shopify.com"' ||
          "$wba_input" != *'"@authority"'* || "$wba_input" != *'"signature-agent"'* ||
          "$wba_input" != *'tag="web-bot-auth"'* ]]; then
      echo "ERROR Web Bot Auth: incomplete or malformed values in .env.shopify-web-bot-auth" >&2
      exit 2
    fi
    wba_expires="$(grep -oE ';[[:space:]]*expires=[0-9]+' <<<"$wba_input" | grep -oE '[0-9]+$' || true)"
    if [[ -z "$wba_expires" || "$wba_expires" -le "$(date +%s)" ]]; then
      echo "ERROR Web Bot Auth: signature has no expiry or has expired — create a replacement in Shopify (Online Store → Preferences → Crawler access)" >&2
      exit 2
    fi
    CURL_HEADERS=(-H "Signature-Input: $wba_input" -H "Signature: $wba_sig" -H "Signature-Agent: $wba_agent")
    echo "info  signed requests (Web Bot Auth expires $(date -d "@$wba_expires" +%Y-%m-%d))"
  fi
  unset wba_input wba_sig wba_agent
fi
[[ ${#CURL_HEADERS[@]} -eq 0 ]] && echo "info  unsigned requests"

# fetch <path>: prints the page HTML; retries on 429 (Shopify rate-limits bursts of curl).
fetch() {
  local attempt body status
  body="$(mktemp)"
  for attempt in 1 2 3 4; do
    sleep 2
    if [[ ${#CURL_HEADERS[@]} -gt 0 ]]; then
      status="$(curl -sS -A "$UA" "${CURL_HEADERS[@]}" -o "$body" -w '%{http_code}' "$BASE$1" || echo 000)"
    else
      status="$(curl -sSL -A "$UA" -o "$body" -w '%{http_code}' "$BASE$1" || echo 000)"
    fi
    case "$status" in
      2??) cat "$body"; rm -f "$body"; return 0 ;;
      3??) echo "      $1 redirected (not followed while signed)" >&2; break ;;
    esac
    sleep $((attempt * 5))
  done
  rm -f "$body"
  return 1
}

robots_of() {
  local html
  html="$(fetch "$1")" || { echo "__FETCH_ERROR__"; return; }
  grep -oE '<meta name="robots"[^>]*>' <<<"$html" || true
}

expect() { # expect <noindex|index> <path> <label>
  local want="$1" path="$2" label="$3" got
  got="$(robots_of "$path")"
  if [[ "$got" == __FETCH_ERROR__ ]]; then
    printf 'ERROR %-8s %s  (could not fetch %s)\n' "$want" "$label" "$path"
    fail=1
    return
  fi
  if [[ "$want" == noindex && "$got" == *noindex* ]] || [[ "$want" == index && "$got" != *noindex* ]]; then
    printf 'ok    %-8s %s\n' "$want" "$label"
  else
    printf 'FAIL  %-8s %s  (got: %s)\n' "$want" "$label" "${got:-no robots tag}"
    fail=1
  fi
}

# The tracking-param case is the one that depends on content_for_header "pageurl".
if ! html="$(fetch "$PRODUCT?_pos=1")"; then
  echo "ERROR could not fetch $BASE$PRODUCT (rate-limited or down) — results below may be unreliable"
  fail=1
elif grep -q '"pageurl":"' <<<"$html"; then
  echo 'ok    content_for_header still contains "pageurl"'
else
  echo 'FAIL  content_for_header no longer contains "pageurl" (tracking-param noindex is silently off)'
  fail=1
fi

expect noindex "$PRODUCT?_pos=1&_fid=abc&_ss=c"        "tracking params (_pos/_fid/_ss)"
expect noindex "$PRODUCT?pr_prod_strat=e5&pr_rec_id=1" "recommendation params (pr_rec_*)"
expect index   "$COLLECTION?page=2"                    "pagination (indexable, self-canonical)"
expect noindex "$COLLECTION?sort_by=price-ascending"   "sort"
expect noindex "/collections/all?filter.p.product_type=Bookcases" "filter"
expect index   "$PRODUCT"                              "clean product URL"
expect index   "$COLLECTION"                           "clean collection URL"

exit "$fail"
