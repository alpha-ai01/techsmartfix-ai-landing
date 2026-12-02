# Project Audit and Fix Plan

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

Tracks audit findings, source fixes, evidence, and remaining external blockers.

## Repository state

- Branch: `fix/techsmartfix-ai-landing-integrations`
- Working tree: clean before repairs; now contains only repair changes.
- Origin: `alpha-ai01/techsmartfix-ai-landing`.

## Confirmed findings

| Severity | Finding | Status | Evidence |
|---|---|---|---|
| P0 | old and candidate backend hosts differed | Canonical host aligned | `techsmartfix-ai-landing.onrender.com` |
| P1 | health endpoint was liveness only | Fixed | `/health/live` and `/health/ready` |
| P1 | package metadata lacked start/check/dev scripts | Fixed | `package.json` |
| P1 | every embedding 400 was location fallback | Fixed | exact location classifier |
| P1 | retrieval dropped keyword-only records | Fixed | hybrid vector/keyword scoring |
| P1 | Worker accepted upstream 200 without receipt | Fixed | success receipt validation |
| P1 | email UI implied sync/success | Fixed | honest draft instructions |
| P1 | public RAG dump endpoint was exposed | Disabled | `/api/rag/query` now 404 |
| P2 | no CI workflow | Added | `.github/workflows/ci.yml` |
| P0 | live `/health/live` returned 404 | Fixed in source; deployment pending | liveness route and lazy Firebase initialization |
| P0 | live `/health/ready` timed out | Bounded to 5 seconds; deployment pending | redacted timeout/unavailable response |

## Remaining risks

- Live Render service URL/custom-domain status not verified through Dashboard.
- Live Firebase project/IAM/credentials not verified.
- Gemini live model/quota availability not verified.
- Worker live source/bindings/Email Routing not verified.
- GitHub CI run history unavailable due unauthenticated `gh`.
- Cloudflare live state was supplied in the audit report but not revalidated in this repair session.

## Local validation

- `npm run check`: passed.
- `npm test`: 17 passed, 0 failed.
- `git diff --check`: passed.

## Not changed

No production deploy, DNS, Pages, Worker, Render, Firebase data/rules/IAM, Email Routing, secret, or remote push was changed.
