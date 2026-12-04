# Testing

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

Run local, mocked tests without production writes.

## Commands

```bash
npm ci
npm run check
npm test
npx wrangler deploy --dry-run
git diff --check
```

## Existing results

The repaired tree passed 21 Node tests. They cover:

- Express liveness/readiness
- CORS allow/deny
- webhook secret validation
- quota-safe ingestion/chat
- Firebase credential JSON/file/ADC behavior
- keyword matching and Gemini fallback
- Email Worker sender and parsing behavior

The production dependency audit (`npm audit --omit=dev`) reported 0 vulnerabilities. The full audit still reports issues in development tooling; available force fixes would downgrade Firebase CLI or Wrangler across major versions and were not applied.

## External smoke tests

Use provider Dashboards or isolated environments for:

- Render service start and logs
- live readiness
- live Firestore read/write
- Gemini embedding/chat
- Email Routing to Worker
- Worker receipt and idempotent updates

Do not run destructive tests against production Firestore.

## Expected failure handling

Tests must remain visible and fail on missing prerequisites. Do not disable tests or reduce checks to pass.

## Rollback

If a testable source change fails, revert it through Git review. Provider configuration rollback requires provider-specific procedures.

## Verification status

Verified: local test commands and pass count.

Not yet verified: external end-to-end providers.
