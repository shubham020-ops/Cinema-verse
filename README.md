# Cineverse

Cineverse is a React streaming frontend with a separate Node.js API. The API keeps account data, the movie catalog, access rules, and background work on the server. The browser never receives database credentials or TMDB secrets.

## What the backend does

The API runs on Express and exposes versioned JSON endpoints under `/api/v1`. The frontend calls those endpoints through `src/services/api` and the repository modules in `src/services/repositories`. A route validates a request and checks access; a service holds the business rules; Prisma reads and writes PostgreSQL. Redis stores short lived public catalog responses, distributed rate counters, and BullMQ queues. The worker sends email and imports TMDB titles outside the request that queued the work.

An API is a set of URLs that programs use to exchange data. For example, the React home page asks `GET /api/v1/titles/featured` for featured titles. Express middleware runs before route handlers to set security headers, check request origin and CSRF tokens, attach a request ID, limit traffic, and turn errors into a consistent response.

## Run it locally

You need Node.js 22.12 or newer and Docker Desktop (or your own PostgreSQL and Redis services). From the project root in PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item .env.example .env
```

Edit `backend/.env`. Set two different random secrets (at least 32 characters), keep the database URL pointed at `localhost` for commands run on Windows, and add TMDB_API_KEY or TMDB_ACCESS_TOKEN if you want to import metadata. TMDB_ACCESS_TOKEN accepts TMDB's API Read Access Token; TMDB_API_READ_ACCESS_TOKEN remains supported for existing setups. For example, generate a secret in PowerShell with:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Use a different generated value for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Then start PostgreSQL, Redis, the API, and worker:

```powershell
docker compose -f backend/docker-compose.yml up --build -d
```

The Compose API applies migrations when it starts. Set `ADMIN_BOOTSTRAP_EMAIL` and a unique `ADMIN_BOOTSTRAP_PASSWORD` in `backend/.env`, then seed roles, permissions, genres, and the initial super administrator from the project root:

```powershell
npm run db:seed
```

Set the frontend API URL in the root `.env`:

```env
VITE_API_BASE_URL=http://localhost:3001/api/v1
```

Start the React development server with `npm run dev`. The API is at `http://localhost:3001`; liveness is `GET /health`, dependency readiness is `GET /health/ready`, and interactive API docs are at `http://localhost:3001/docs`.

To run the API and worker directly on Windows instead of in Compose, keep only PostgreSQL and Redis running in Compose, then use separate terminals:

```powershell
docker compose -f backend/docker-compose.yml up -d postgres redis
npm run db:migrate:deploy
npm run db:seed
npm run dev:backend
```

In another terminal, run `npm run worker:backend`. The local `.env` contains development values only. Replace the Compose secrets and database password before any shared or deployed environment.

## Database and background work

PostgreSQL stores:

- Users, role permissions, refresh sessions, and one-time email/password tokens.
- Movies, genres, cast/crew, TV shows, seasons, and episodes.
- Watchlists, favorites, watch progress, reviews, and ratings.
- Notifications, subscription entitlements, payment references, import history, and admin audit logs.

Foreign keys keep child records tied to their owner/title. Indexes support catalog filters and account history. A partial PostgreSQL index ensures one movie-level watch-progress row per account even though episode IDs are nullable. Use Prisma migrations to change this schema; do not edit a deployed database by hand.

Redis is shared by API instances. It holds rate counters, a short public catalog cache, and BullMQ jobs. The `worker` service processes TMDB imports and email. Jobs retry a limited number of times and record their status so an admin can inspect import failures.

TMDB is a metadata source. Search and preview calls stay on the server; an administrator confirms an import, then a database transaction saves the title, seasons, episodes, genres, and people. Duplicate TMDB IDs are rejected, import results are recorded, and the public cache is cleared. TMDB does not provide movie streaming files. Follow TMDB attribution and licensing terms for your use case.

## Authentication and security

Passwords are hashed with Argon2id. Authentication uses a short-lived signed access token and a rotating opaque refresh token in HTTP-only cookies. Refresh token hashes are stored in PostgreSQL; sessions can be listed, revoked one at a time, or revoked together. State-changing requests need the matching `XSRF-TOKEN` cookie and `X-XSRF-TOKEN` header. The frontend client gets a CSRF token before a mutation and retries once after a refresh.

Roles and permissions are stored in PostgreSQL and loaded from the current session. The API ignores role fields submitted by the browser. Rate limits use Redis and fail closed on sensitive routes if Redis is unavailable, unless the development-only memory fallback is explicitly enabled.

Configure `FRONTEND_URL` for the exact browser origin. Production must use HTTPS and `COOKIE_SECURE=true`, strong unique JWT secrets, a managed PostgreSQL database, and a shared Redis service. See [SECURITY.md](SECURITY.md) for the controls and external service boundaries.

## Video playback and billing boundary

Playback is private: public title responses omit stream URLs and track URLs. `GET /api/v1/movies/:id/playback` checks the signed-in account and its active subscription, then calls a configured licensed provider adapter. Set `VIDEO_PROVIDER_MODULE` to an absolute path or `file:` URL for a server-side ES module that exports `authorizePlayback({ title, user, asset })`. It must return an HTTPS `url`, an `expiresAt` in the future (no more than 24 hours away), and optional stream variants/subtitles. Every returned URL must use an exact host listed in `MEDIA_ALLOWED_HOSTS`. The API returns 503 when no provider is configured; it never invents or scrapes a stream.

The database includes subscription and payment-reference records, and playback checks entitlements. A payment processor, checkout, and signed webhook are deployment-specific integrations and are not included here. Do not grant an active subscription based on a value sent by the browser. The provider/payment adapter must create or update entitlements only after trusted server-side confirmation.

## Endpoint reference

All routes below are under `/api/v1`. Responses use `{ success, data, message }`; paginated lists also include `meta.pagination`. Errors use `{ success: false, message, code }`. Public catalog routes return only published titles. Account routes require sign-in; admin routes require the relevant database permission.

| Area | Routes |
| --- | --- |
| Health and docs | `GET /health`, `GET /health/ready`, `GET /openapi.json`, `/docs` |
| Authentication | `GET /auth/csrf`, `POST /auth/register` (also `/auth/signup`), `POST /auth/login, POST /auth/admin/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/auth/verify-email/send`, `GET /auth/me`, `/auth/sessions`, `DELETE /auth/sessions/:id` |
| User profile | `GET /users/me`, `PATCH /users/me`, `DELETE /users/me`, `PATCH /users/me/password`, `GET/DELETE /users/me/avatar`, `POST /users/me/avatar/upload-url` |
| Movies/catalog | `GET /movies` (also `/titles`), `/movies/:id` (also `/titles/:id`), `/movies/featured`, `/movies/trending`, `/movies/popular`, `/movies/top-rated`, `/movies/upcoming`, `/movies/search?q=...` |
| Series | `GET /series`, `/series/:id`, `/series/:id/seasons`, `/series/:id/seasons/:seasonNumber/episodes` |
| Discovery | `GET /genres`, `/genres/:id`, `/genres/:id/movies`, `/genres/:slug/titles`, `/catalog/filters`, `/recommendations`, `/people/popular`, `/search/trending` |
| Playback and reviews | `GET /movies/:id/playback?episodeId=...`, `GET /movies/:id/reviews` (also `/titles/:id/reviews`), `POST /movies/:id/reviews`, `PATCH /reviews/:id`, `DELETE /reviews/:id` |
| Account activity | `GET /watchlist` (also `/me/watchlist`), `POST /watchlist`, `DELETE /watchlist/:movieId`, `GET/POST/DELETE /history`, `PATCH/DELETE /history/:id`, `GET /notifications`, `PATCH /notifications/:id/read`, `/notifications/read-all` |
| Administration | `GET /admin/dashboard`, `/admin/users`, `/admin/movies`, `/admin/titles`, `/admin/import-jobs`, `/admin/audit-logs`; `PATCH /admin/users/:id/status`, `POST /admin/movies`, `PATCH /admin/movies/:id`, `DELETE /admin/movies/:id`, `POST /admin/movies/import`, `POST /admin/import/search`, `GET /admin/import/preview/:mediaType/:tmdbId`, `POST /admin/import`, `GET /admin/import-jobs/:id`, `POST /admin/media/upload-url` |
| Contact | `POST /contact` |

Catalog lists accept `page`, `limit`, `q`, `genre`, `year`, `language`, `country`, `rating`, `quality`, and `sort`. The admin import flow is search → preview → confirm; confirmation queues a job and returns a job ID.

## Project layout

```text
src/                         React application
src/services/api/            HTTP client, CSRF and response handling
src/services/repositories/   Frontend API calls grouped by feature
backend/src/routes/           Express route handlers
backend/src/services/         Authentication, catalog, TMDB and storage rules
backend/src/middleware/        Authentication, cache and CSRF checks
backend/src/security/          Cookies, URL rules, rate limits and crypto helpers
backend/prisma/schema.prisma   PostgreSQL models and relationships
backend/prisma/migrations/     Versioned database changes
backend/src/worker.js          Background queues
backend/src/openapi.js         Swagger/OpenAPI route reference
```

When adding an API, validate its path, query, and body at the route; check ownership and permissions on the server; put business rules in a service; return the standard response shape; add it to OpenAPI and this route table; and add unit or integration coverage. For a database change, edit `backend/prisma/schema.prisma`, then run `npm run db:migrate` from the `backend` folder with a local database available. Review the generated SQL before deploying it with `npm run db:migrate:deploy`.

## Quality checks

```powershell
npm run lint
npm run lint:backend
npm test
npm run test:backend
npm run test:backend:integration
npm run build
```

Backend unit tests use isolated service doubles and need no external services. HTTP integration tests bind temporary loopback ports. E2E tests require a running frontend/API, seeded catalog data, and credentials set in `CINEVERSE_E2E_EMAIL` / `CINEVERSE_E2E_PASSWORD`. Load tests use the separate k6 CLI and must only target a controlled environment; set `K6_BASE_URL` to that API before `npm run test:backend:load`.

## Deployment checklist

- Run the API and worker as separate non-root Node.js processes/containers; use the included Dockerfile and Compose file as a local starting point.
- Use managed PostgreSQL and Redis with private networking, connection limits, TLS where supported, automated backups, and restore drills.
- Configure `DATABASE_URL`, `REDIS_URL`, unique JWT secrets, `FRONTEND_URL`, `COOKIE_SECURE=true`, and `NODE_ENV=production`. Configure SMTP, object storage, TMDB, licensed playback, and billing integrations only when available.
- Run `npm run db:migrate:deploy` once as a release step before serving new application instances. Run `npm run db:seed` for initial roles and genres; bootstrap the first admin with environment values in a secure one-time process.
- Terminate TLS at a trusted reverse proxy, configure `TRUST_PROXY` to the known proxy hop count, set allowed CORS origins, and never expose the database, Redis, admin secret, or storage credentials publicly.
- Monitor `/health/ready`, request IDs, API error rates, queue failures, database pool use, Redis latency, and storage/provider errors. Rotate secrets, retain audit logs, and document backups and incident response.
