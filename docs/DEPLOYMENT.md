# Configuration and deployment checklist

## Local

Copy backend/.env.example to backend/.env. Local development can use the default SQLite database. The .env file and database are not source artifacts. Never paste provider or service account keys into browser configuration, test output or a Git commit.

| Backend configuration | Purpose |
|---|---|
| APP_ENV / NODE_ENV | Environment marker; use production when exposing a service |
| SECRET_KEY | Strong unique server-only signing secret; required in production |
| DATABASE_URL | SQLite for local use; PostgreSQL for a persistent shared deployment |
| ALLOWED_ORIGINS | Explicit browser origin allowlist |
| GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY | Optional model-provider credentials |
| FIREBASE_SERVICE_ACCOUNT | Optional server-side Firebase service account JSON |
| AI_DAILY_LIMIT, AI_GLOBAL_DAILY_LIMIT | Per-account and service-wide daily AI allowances |

Generate a secure signing secret locally if required; store it in the backend environment, not the repository.

```sh
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Without provider keys, local account and document operations can run, but AI-assisted requests return an unavailable response. Only set frontend VITE_FIREBASE_* variables when a Firebase project is intentionally configured. Never expose backend or AI-provider secrets through VITE_* variables; these are compiled into public frontend assets.


## Free-tier model configuration

Keep paid billing disabled and use only accounts that are eligible for these documented free allowances. A key alone does not prove that a provider is free, available, or permitted for your data.

| Provider | Model ID | Requirement |
|---|---|---|
| Gemini | `gemini-3.5-flash-lite` | [Free-tier pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) on an eligible unbilled project |
| OpenRouter | `openai/gpt-oss-120b:free` | [Explicit free variant](https://openrouter.ai/openai/gpt-oss-120b:free); keep the `:free` suffix |
| Groq | `openai/gpt-oss-120b` | [Free-plan rate limits](https://console.groq.com/docs/rate-limits); never enable a paid account for this deployment |

The optional Cerebras integration is not part of the verified free-tier configuration; leave its key blank. Free quotas, access, and model availability can change. Do not enable paid billing or deploy a different model without verifying its current terms and cost. Free-plan limits cover actual provider attempts, and fallback can consume quota from multiple services.

Use synthetic or anonymized, non-confidential content. Model providers may retain prompts and responses, and some free plans use them to improve products or models. Google explicitly describes how [unpaid services use submitted content](https://ai.google.dev/gemini-api/terms). OpenRouter routes according to endpoint policies and account settings ([privacy and routing](https://openrouter.ai/docs/faq)). Redaction cannot ensure anonymity; do not submit personal or confidential material. Local deletion does not erase provider-side records.

## Production layout

- Build the frontend with the committed npm lockfile, using Node.js 24.15+ LTS.
- Use VITE_API_URL set to the backend public HTTPS origin plus /api (or an explicitly configured same-origin reverse proxy).
- Host the built frontend/dist directory with single-page application fallback. The root Vercel configuration builds from the repository root and serves frontend/dist. If hosting only frontend/, use that directory's configuration instead.
- Start the backend from backend/ with the actual Python dependencies installed. The Render configuration is only a deployment template, not a verified live deployment.
- Configure a strong unique secret, exact allowed frontend origins, environment-specific provider keys and persistent storage. Optional Firebase credentials must match the frontend's intended project.
- Back up the database before schema migration. Resolve duplicate old records explicitly rather than discarding them. Legacy local and Firebase identities are not automatically merged; recover an affected account through a verified manual process.
- Do not treat a health endpoint returning 200 as proof that login, storage, model providers, or cross-browser speech are working.

## Release gate

1. Run dependency install, frontend build, backend unit tests and mocked browser E2E.
2. Check secret handling, provider limits, CORS and access control using test accounts, not personal data.
3. Verify model configuration and failure handling in staging after explicit authorization; do not send a user's private resume.
4. Check deployment URLs, login, session restoration, data persistence, deletion and report export.
5. Publish only after review and approval. No deployment or credential provisioning is performed by the repository CI.
