# RAG Pipeline

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

This document defines ingestion, retrieval, grounding, and provider-error behavior.

## Ingestion

1. Clean email text and remove common signatures.
2. Split content into chunks of 700 characters with overlap.
3. Generate an embedding for each enriched chunk.
4. Store a keyword-only record if and only if a precise location/region unsupported 400 is confirmed.
5. Fail on auth, invalid request, model, permission, quota, network, and provider 5xx conditions.
6. Replace the matching title/category batch with deterministic chunk IDs.

## Retrieval

Retrieval reads at most 250 recent records. It combines:

- 70% cosine similarity for same-dimension vectors
- 30% deterministic keyword similarity

Keyword-only records remain eligible. The result threshold is 0.2 for grounded chat; lower-confidence evidence returns the no-evidence answer.

## Gemini failures

- 429/RESOURCE_EXHAUSTED: stop or bounded fallback only.
- Chat fallback: at most one fallback model attempt.
- Invalid 400: visible configuration/request failure, not classified as location fallback.
- Missing API key: configuration error.
- Network/timeout/5xx: safe service unavailable response.

## Grounding

Generated answers use only retrieved text. No evidence yields `NO_RAG_ANSWER`. Prices, inventory, warranties, and policies are never invented.

## Tests

```bash
npm test
npm run check
```

Tests cover Thai/English keyword matching, precise location classification, bounded chat fallback, and quota behavior.

## Rollback

Revert source or disable the ingestion endpoint if data integrity is uncertain. Do not delete unknown Firestore records without an approved data-recovery procedure.

## Verification status

Verified: source behavior and unit tests.

Not yet verified: live Gemini model availability/quota and live retrieval quality.
