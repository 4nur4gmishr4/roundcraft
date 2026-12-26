# Release status

Local checkpoint prepared 26 December 2026. This is not a new production release.

## Versions

- `backend/requirements.txt`: `fastapi==0.141.1`, `uvicorn==0.52.1`, `SQLAlchemy==2.0.52`, `pydantic==2.13.4`
- `frontend/package.json`: `1.0.0`; Node `^22.22.2 || ^24.15.0 || >=26.0.0`
- `package.json`: `1.0.0`; Node `^22.22.2 || ^24.15.0 || >=26.0.0`

Package versions are as declared in the source; no release tags were created. Dependency lockfiles remain authoritative.

## Verification

24 backend and 26 frontend tests passed; 6 of 8 changed browser checks verified. Earlier frontend deployed. Results refer to the stated local checkpoint, not an independent rerun of every suite during commit preparation.

## Before publishing

Verify remaining browser cases, backend connectivity, configured model providers and auth before production.
