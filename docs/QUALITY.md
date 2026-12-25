# Quality and known limits

## What is checked

- Frontend type checking and production bundle generation.
- Backend unit and integration tests using isolated test configuration.
- Frontend unit tests covering typed API parsing, auth/session lifecycle, storage and utilities.
- Playwright browser tests against a production frontend build with deterministic, in-memory mock API responses and third-party requests blocked.

The mocked browser suite verifies frontend behavior and contract wiring. It is not proof that a real provider responds correctly or that a deployed database and service are available. Screenshots produced by the test use synthetic identities and synthetic coaching responses.

## Local verification

| Check | Observed result |
| --- | --- |
| Backend `python -m unittest discover -s tests -v` | 24 passing tests, including real PDF/DOCX extraction, hostile-file rejection and mocked outbound PII/URL redaction |
| Backend `python -m pip check` | No broken requirements |
| Backend dependency advisories | Earlier audit: 53 exact installed direct/transitive versions returned zero active advisory records from official PyPI version metadata; no guarantee for future transitive resolutions |
| Frontend `npm run test:frontend` | 26 passing tests in six files |
| Frontend `npm run build` | Type checking and production compilation succeeded; main JS 500.46 kB (160.01 kB gzip), main CSS 22.89 kB (5.50 kB gzip). Vite emitted a 500 kB chunk warning. |
| Local browser + real API/SQLite integration with deterministic AI stubs | Final integrated run passed signup, real DOCX extraction, resume review/job comparison with deterministic AI stubs, five questions including one skip, reload recovery, final persisted feedback, analytics/company guide, resume deletion, and mobile settings (no page errors) |
| Browser suite | Earlier baseline: 8/8 across initial isolated run and corrected target rerun. Latest privacy revision: 6/8 completed successfully, including all changed consent flows and responsive public routes; two workspace/theme checks interrupted by environment disconnection and awaiting CI. |
| Frontend dependency audit | Zero reported npm vulnerabilities at the checked dependency revision |

Browser checks run with a production Vite build, deterministic mock API, and synthetic data. An earlier browser run exposed a test interaction with a consent checkbox that intentionally disappears after acknowledgment; two other checks timed out on a heavily contended host. After correcting the harness and running with one worker, all three passed. Coverage included 15 public/auth/static routes, six protected workspace routes, active interview and feedback at 1440/390/320px, theme persistence, visible keyboard focus, expired authorization, explicit upload/model consent, resume deletion, session restoration, a skipped answer, one finalization and report export. Route-smoke checks recorded no console or page errors. Real provider, Firebase and live deployment tests remain separate.

## Limits

- AI scores and recommendations are qualitative model output, not calibrated predictions or a measurement of candidate employability.
- Model availability, latency and provider prices/quotas can change. Provider fallback is not unlimited or free by guarantee.
- No live model-provider or Firebase account is needed for the mocked browser suite.
- Browser speech recognition and voices vary; physical microphone and mobile-device tests are separate from automated Chromium tests.
- Public release needs production threat modeling, dependency review, real isolated integration testing, backups and retention policy, and operational monitoring.
