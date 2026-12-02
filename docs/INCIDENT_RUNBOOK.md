# Incident Runbook

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

Use for backend, RAG, Worker, or provider incidents. Do not mutate live resources without authorization.

## Symptoms and checks

### Backend unavailable

1. Check Render deploy state and logs.
2. Call `/health/live`.
3. Call `/health/ready`.
4. Verify Start Command and `PORT`.
5. `/health/live` 404 means the deployed revision does not contain this repair.
6. `/health/ready` timeout may indicate credential, Firestore access, or network delay; the route should return 503 within the configured timeout after deployment.

### Firestore unavailable

1. Check credential variable names only.
2. Confirm credential project ID matches `FIREBASE_PROJECT_ID`.
3. Review IAM and Firestore status.
4. Do not log private-key content.

### Gemini quota/model failure

1. Inspect sanitized provider status and error code.
2. Verify model names.
3. Confirm quota and API availability.
4. Stop retries after the bounded fallback.

### Email update not ingested

1. Verify sender allowlist and Email Routing destination.
2. Verify Worker `RAG_UPDATE_URL`.
3. Confirm Render secret binding presence; never print it.
4. Inspect Worker and Render sanitized errors.
5. Retry only if idempotency is preserved.

## Rollback

Rollback the latest reviewed source deployment. Restore a verified previous provider binding or route where the provider supports rollback. Reconcile rather than deleting unrelated Firestore records.

## Escalation

Escalate missing credential/provider access to the repository or infrastructure owner. Provide variable names and status codes only.

## Verification status

Verified: source endpoints and testable failure classes.

Not yet verified: live incident state and provider logs.
