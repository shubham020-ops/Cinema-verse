# Cineverse deployment readiness

## Summary

The customer, admin and API images built independently. Existing API and worker readiness checks passed with PostgreSQL and Redis connected. The revised images have not replaced the running services.

## Verification

| Area | Result |
| --- | --- |
| Frontend and admin Vite configuration | Separate builds passed in their Docker images |
| Backend entry point | API image built with node src/server.js |
| Packages and workspaces | Root npm ci dry-run passed; clean Docker installs passed for the individual build paths |
| Docker contexts | Frontend and admin require the repository root; backend/Dockerfile uses backend/; deploy/Dockerfile uses the repository root |
| Compose | Root, backend and production files passed syntax validation without resolving environment files |
| SPA routing | Both standalone Nginx images served a deep link |
| API proxy | Both standalone images forwarded readiness to the existing API |
| API and worker | Existing containers returned readiness HTTP 200 |
| PostgreSQL and Redis | Existing API reported both dependencies ready |
| Migrations | Read-only Prisma migration status reported current on the existing database |
| Persistence | Root Compose references external PostgreSQL and Redis volumes; backend Compose uses named volumes |
| Shutdown | API, worker and media worker cleanup paths reviewed and updated; live signal behavior was not exercised |
| HTTPS and CORS | Unverified. Security configuration and secret inspection were outside this audit |

The production Compose file uses externally supplied database and Redis connections. Its background worker now starts by default and waits for API readiness. The media worker remains optional under the media profile.

## Changes

- Added a shared Nginx template for standalone images with API and health proxy routes and SPA fallback.
- Standalone images accept API_UPSTREAM at container startup. Set it to the API origin without a trailing slash when using the default relative API URL.
- API listen errors now initiate shutdown with a failing exit status.
- Background worker cleanup has a bounded shutdown and attempts resource cleanup after a failed close.
- Media worker cleanup closes resources after jobs finish. Its production Compose grace period is 30 minutes.
- Compose grace periods for the API and standard worker are 20 seconds.
- Local Prisma migration and seed scripts now use explicit entry points.

## Environment separation

Public Vite build settings include VITE_API_URL, VITE_ADMIN_URL and VITE_FRONTEND_URL. The standalone Nginx images use API_UPSTREAM at runtime. Backend connection settings include DATABASE_URL and REDIS_URL. Root Compose expects configured connection values and existing external volumes.

No environment files were opened. Secret exposure was not checked. CORS and HTTPS behavior require separate verification.

## Deployment boundaries

Build the standalone web images from the repository root with frontend/Dockerfile or admin/Dockerfile. Build the API from backend/ or use the api target in deploy/Dockerfile. The latter also provides web, admin-web and media targets.

Root Compose provides PostgreSQL, Redis, API, worker, frontend and admin. The production Compose file targets external data services and optional media processing. Its web targets proxy API requests through the application server.

## Remaining verification

- Start the revised images in an intended staging environment and confirm readiness and graceful shutdown.
- Verify browser workflows and provider integrations against the intended deployment.
- Verify environment-specific CORS, HTTPS and secret handling separately.
- Migration status was checked without applying migrations. Direct destructive SQL statements were not found by the limited scan, but this does not establish that every migration is safe on every existing database.

No migrations were applied, no existing containers were replaced and no Docker volumes or database data were removed.
