# Environment Variables

Updated: 2026-12-02 | Baseline: `24270c852b004fbc26d1b88503d3b6d72c3c9490`

## Purpose and scope

Use variable names to configure services; never place values in source or logs.

| Name | Used by | Required | Classification |
|---|---|---:|---|
| `PORT` | Express | Optional (defaults to `10000`) | Public |
| `CORS_ORIGINS` | Express | Optional | Public |
| `GEMINI_API_KEY` | Render | Yes for chat/embeddings | Secret |
| `GEMINI_EMBEDDING_MODEL` | RAG | Optional | Public |
| `GEMINI_CHAT_MODEL` | RAG | Optional | Public |
| `GEMINI_CHAT_FALLBACK_MODEL` | RAG | Optional | Public |
| `RAG_UPDATE_SECRET` | Render/Worker | Yes | Secret |
| `RAG_COLLECTION` | Render | Optional | Public |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Render | One credential source | Secret |
| `GOOGLE_APPLICATION_CREDENTIALS` | Render | One credential source | Secret path/config |
| `FIREBASE_PROJECT_ID` | Render | Recommended | Public |
| `READINESS_TIMEOUT_MS` | Render | Optional | Public |
| `RAG_UPDATE_URL` | Worker | Yes | Public |
| `ALLOWED_SENDERS` | Worker | Yes | Sensitive, but not browser-secret |
| `BACKEND_PUBLIC_ORIGIN` | Documentation/config | Recommended | Public |

## Credential selection

Production should select exactly one supported Firebase credential source:

1. Preferred: Render Secret File mounted at `GOOGLE_APPLICATION_CREDENTIALS`.
2. Alternative: protected `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Fallback: ADC only when the Render runtime is configured to provide it.

Do not display credential values. `initFirestore()` validates the service-account type, project ID, and private-key presence for explicit credentials.

## Validation

```bash
npm run check
npm test
npm start
curl -i http://127.0.0.1:10000/health/live
curl -i http://127.0.0.1:10000/health/ready
```

## Rollback

Restore the previous named environment binding only through the provider's approved configuration workflow. Do not print or paste secret values into Git.

## Verification status

Verified: source variable names and local placeholder structure.

Not yet verified: live Render/Worker values and Firebase project ID.
