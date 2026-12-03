# Deployment

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

This is a release-preparation guide for repository changes. No deployment was performed during this repair.

## Prerequisites

- Approved PR and merge process.
- Render service access.
- Cloudflare Worker and Pages access.
- Firebase and Gemini credentials if external validation is authorized.

## GitHub

```bash
git switch fix/techsmartfix-ai-landing-integrations
npm ci
npm run check
npm test
git diff --check
```

Merge only after CI passes and review confirms no secret files.

## Cloudflare Pages

Keep the static build; source uses relative assets and `site-config.js`. Verify production branch `main`, commit, and custom domains from Dashboard before release.

## Render

1. Verify service URL and custom-domain attachment.
2. Set Start Command to `npm start`.
3. Set Node.js 20.
4. Set **Health Check Path** to `/health/live`. This checks process liveness without making deploy health depend on Firestore availability.
5. Configure secrets without displaying values.
6. Deploy a reviewed commit.

## Cloudflare Worker

Keep deployment dashboard-managed unless repository config is deliberately adopted. Verify `RAG_UPDATE_URL`, sender allowlist, and secret separately. Do not run `wrangler deploy` or `wrangler secret put` without explicit approval.

Local validation:

```bash
npx wrangler deploy --dry-run
npm test
```

## Release verification

Check HTTP status for live liveness/readiness, demo chat, and webhook route. Compare deployed commit IDs to source.

## Rollback

Revert/rollback the repository commit first. Each provider uses an independent rollback action; do not claim rollback until provider deployment records show the prior source/commit.

## Verification status

Latest verification (2026-12-03):

- Render `/health/live`: HTTP 200.
- Render `/health/ready`: HTTP 200; Firestore ready and Gemini/webhook configuration present.
- Live demo-chat request: HTTP 200 with the safe no-evidence fallback and no sources. This confirms the route responds, but does not confirm a grounded Gemini chat or retrieval result.
- Email Worker unit tests and Wrangler dry-run passed. Live Email Routing delivery was not tested.
- Production dependency audit: 0 vulnerabilities. Full audit still reports vulnerabilities in development tooling; forced fixes require breaking tool downgrades and were not applied.
- The Render Dashboard Health Check Path was not inspected or changed; set it to `/health/live`.
