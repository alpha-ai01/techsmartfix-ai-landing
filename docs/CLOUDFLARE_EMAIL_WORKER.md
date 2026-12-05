# Cloudflare Email Worker

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

The Worker parses inbound email and forwards it to Render. No live Worker/deployment mutation was made.

## Request flow

1. Email Routing accepts `update@techsmartfix-it.org`.
2. Sender allowlist performs exact case-insensitive matching.
3. Raw size, body size, and text attachment limits are enforced.
4. Worker posts JSON to `RAG_UPDATE_URL`.
5. Worker sends `RAG_UPDATE_SECRET` through `x-webhook-secret`.
6. Worker rejects the email unless Render returns a success receipt containing `ok: true` and `data.batch_id`.

## Bindings

- `RAG_UPDATE_URL`: `https://bot.techsmartfix-it.org/api/knowledge/update` (Render custom domain).
- `RAG_UPDATE_SECRET`: secret.
- `ALLOWED_SENDERS`: comma-separated exact sender addresses.
- `GOOGLE_APPLICATION_CREDENTIALS`: live binding observed outside repository; source does not use it and removal requires explicit approval.

## Test procedure

```bash
npm test
npx wrangler deploy --dry-run
```

Tests cover plain/attachment parsing, empty allowlist, URL/secret forwarding, and upstream receipt handling.

## Upstream failures

HTTP 4xx/5xx/429, timeout, malformed JSON, and network failure reject the email. The Worker waits for the backend receipt and does not claim success on transport acceptance alone.

## Email UI

The landing-page button opens a prefilled email draft. It does not send automatically and does not report database persistence.

## Rollback

Rollback only the reviewed Worker source version through approved Cloudflare controls. Do not remove live secrets or change Email Routing rules as an ad hoc fix.

## Verification status

Verified: source behavior and unit tests.

Not yet verified: live route, deployed source, allowlist value, secret parity, and end-to-end delivery.
