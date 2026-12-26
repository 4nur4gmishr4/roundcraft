# Roundcraft

Practice interviews, review your resume and see where you can improve.

Roundcraft is an interview preparation workspace built with React, TypeScript and FastAPI. It helps candidates prepare for a role, answer practice questions, get structured feedback and track their own practice history.

## What you can do

- Create a practice session for a role and company. Choose the interview style and difficulty.
- Answer questions in writing, or use speech recognition where the browser supports it.
- Review a PDF or DOCX resume and compare it with a job description after consenting to AI processing.
- Explore company preparation suggestions, review completed sessions and export feedback.

AI-generated questions, scores and suggestions are coaching aids, not hiring decisions. They can be incorrect and do not predict employment outcomes. Company guides are generated from model knowledge, not verified live company information.

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript"] --> API["FastAPI"]
    Browser --> Speech["Optional browser speech"]
    API --> Auth["Local JWT / optional Firebase Auth"]
    API --> DB["SQLAlchemy: SQLite or PostgreSQL"]
    API --> AI["Validated response + provider fallback"]
    AI --> Gemini
    AI --> Groq
    AI --> OpenRouter
    AI --> Cerebras
```

## Get started locally

Prerequisites: Node.js 24.15+ LTS, Python 3.12, npm and Git.

Install the frontend and E2E tools:

```sh
npm ci
npm ci --prefix frontend
```

Create an isolated Python environment and copy the backend example configuration:

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Read the example configuration before starting. The local database uses SQLite by default. Supply your own AI provider key only if you want real AI processing. Do not use production credentials or private documents for testing. To start:

```sh
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a separate terminal at the repository root:

```sh
npm run dev
```

Open the local URL printed by Vite. The frontend defaults to the local backend in development; optional Firebase configuration is not required for email/password login through the local API.

## Checks

```sh
npm run test:frontend
npm run build
cd backend && python -m unittest discover -s tests -v
```

Browser checks use mocked API responses. They never call a model provider, Firebase, or a production service:

```sh
npx playwright install chromium
npm run test:e2e
```

For a locally installed Chromium executable, set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to its path.

The optional local integration harness exercises a real FastAPI service, isolated SQLite database and production frontend without real provider calls:

```sh
npm run test:integration
```

Install the local backend environment and browser dependency first. This command uses deterministic model stubs and synthetic test data.

## Documentation

- [Architecture and request flow](docs/ARCHITECTURE.md)
- [Configuration and deployment checklist](docs/DEPLOYMENT.md)
- [Testing and limitations](docs/QUALITY.md)

Maintainer: **Anurag Mishra**. Roundcraft continues the PrepMate AI source and Git history. Dependency and asset licenses remain with their respective owners.

[Release status and verified versions](docs/RELEASE-STATUS.md)
