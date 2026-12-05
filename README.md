# TechSmartFix AI Landing

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

This repository contains the static TechSmartFix AI landing page, Express backend, Gemini RAG service, and Cloudflare Email Worker source. Repository work does not change production infrastructure.

## Verified architecture

- Cloudflare Pages serves the static landing page.
- Express in `server.js` exposes liveness, readiness, demo chat, and email-ingestion endpoints.
- `rag-service.js` uses Firebase Admin and Firestore for RAG records and Gemini APIs for embeddings/chat.
- `src/index.js` parses inbound email and forwards one webhook request to Render.
- Firestore rules restrict direct browser access; runtime access is intended for the trusted Admin SDK.

```mermaid
flowchart LR
  U[User browser] --> P[Cloudflare Pages]
  U -->|POST /api/demo-chat| R[Render Express]
  R -->|Read chunks| F[(Firestore)]
  R -->|Embedding/chat| G[Gemini API]
  E[Email sender] --> W[Cloudflare Email Worker]
  W -->|x-webhook-secret| R
  R -->|Deterministic batch| F
```

## Prerequisites

- Node.js 20.
- npm.
- Optional: Firebase service-account credential for Firestore-backed local tests.
- Optional: Gemini API key for live provider calls.
- No credential is required for most local unit tests.

## Local setup

```bash
npm ci
cp .env.example .env
npm start
```

Visit `http://localhost:36677/health/live` and `http://localhost:36677/health/ready`.

## Commands

```bash
npm run check
npm test
npm start
npm run dev
```

The `/health/live` endpoint is process-only and does not initialize Firebase or call Gemini. `/health/ready` performs a bounded Firestore read with a maximum 5-second timeout and reports only safe dependency status. `/health` is retained as a liveness-compatible alias and must not be interpreted as full readiness.

## Configuration status

**Verified:** repository, branch, baseline commit, source hostnames found, and local test behavior.

**Configured backend hostname:** `bot.techsmartfix-it.org` (Render custom domain). The live Render domain attachment has not been independently verified.

**Not yet verified:** Render custom-domain attachment and live Firestore/Gemini behavior require Dashboard or authenticated provider access.

## Security

Never commit `.env`, service-account JSON, private keys, API keys, or shared webhook secrets. The browser may reference public API origins only.

## Documentation

See `docs/` for architecture, environment, deployment, Firebase, Worker, RAG, testing, runbook, and audit records.
