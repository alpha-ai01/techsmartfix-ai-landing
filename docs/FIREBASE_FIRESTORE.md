# Firebase and Firestore

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

This document describes repository schema and credential rules. No Firebase resource or data was changed.

## Verified repository configuration

`firebase.json` declares Firestore database `(default)`, location `asia-southeast1`, rules, and indexes. Existing data rules deny public reads/writes. The trusted Admin SDK performs backend operations.

## Collection schema

Collection: `rag_knowledge`, configurable through `RAG_COLLECTION`.

Document ID: `<40-character update-key>_chunk_<positive-index>`.

Required fields include:

- `batch_id`, `update_key`, `chunk_index`, `total_chunks`
- `source`, `sender`, `category`, `title`, `content`
- `embedding`, `embedding_model`, `embedding_status`, `embedding_error`
- `updated_at`

## Credential options

1. Render Secret File plus `GOOGLE_APPLICATION_CREDENTIALS`
2. Protected `FIREBASE_SERVICE_ACCOUNT_JSON`
3. ADC when explicitly configured

Set `FIREBASE_PROJECT_ID` to reject a mismatched explicit service-account project.

## IAM

Minimum required capability is read/write access to the selected RAG collection and, for indexed lookup, normal Firestore read capability. Validate least-privilege permissions with your Firebase administrator; do not edit IAM automatically.

## Backup and recovery

Use approved provider backup/export procedures. This repository does not provide destructive Firestore scripts. Ingestion builds records first and commits deterministic replacements in a bounded batch.

## Smoke test

Use only an isolated emulator/test project:

```bash
npx firebase emulators:start
npm test
```

No production document read/write/delete test is authorized.

## Verification status

Verified: rules source and credential selection code.

Not yet verified: live project ID, database state, IAM, and credentials.
