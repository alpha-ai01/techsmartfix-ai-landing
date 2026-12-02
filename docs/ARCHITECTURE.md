# Architecture

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

This document describes the repository-verified request and data flows. It does not assert live provider health.

## Components

| Component | Responsibility | Source |
|---|---|---|
| Cloudflare Pages static site | Public UI | `index.html`, `site-config.js` |
| Express backend | Health, chat, webhook ingestion | `server.js` |
| RAG provider module | Embeddings, retrieval, grounding | `rag-service.js` |
| Firestore | RAG chunk storage | Firebase Admin SDK |
| Gemini | Embedding and grounded chat | Google Gemini API |
| Cloudflare Email Worker | Parse allowlisted email and forward update | `src/index.js` |

## Request flows

### Demo chat

1. Browser calls the public API origin.
2. Express validates message size and applies rate limiting.
3. RAG retrieves chunks by hybrid vector/keyword scoring.
4. Gemini produces a grounded answer only when evidence meets the threshold.

### Email ingestion

1. Email Routing invokes the Worker for the allowed address.
2. Worker enforces sender allowlist and size limits.
3. Worker sends JSON plus `x-webhook-secret` to Render.
4. Express validates the secret and calls ingestion.
5. Render creates deterministic chunk IDs and replaces the matching batch.

## Health model

- `/health/live`: process is alive; no external dependency call or Firebase initialization.
- `/health/ready`: bounded Firestore probe plus configuration status.
- `/health`: backward-compatible liveness alias; not readiness.

## Security boundaries

The browser has no private credentials. Render holds provider credentials and is the only intended Firestore writer. Cloudflare Worker holds only sender policy, public upstream URL, and webhook secret.

## Rollback

Rollback source changes with a normal branch revert/PR. Do not revert or mutate live DNS, Worker, Render, Firebase, or Pages settings without approval.

## Verification

- Verified: source component ownership and local routes.
- Inferred: service relationships from repository/DNS evidence.
- Not yet verified: live network paths and external provider health.
