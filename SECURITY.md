# Cineverse security boundaries

The React app is an untrusted client. A user can change browser state or call endpoints directly, so authorization, ownership checks, input validation, and subscription checks live in the backend.

## Backend controls

- Argon2id password hashes; signed 15-minute access tokens and opaque rotating refresh tokens in HTTP-only cookies.
- Refresh token hashes and revocable sessions in PostgreSQL; session invalidation after password resets and password changes; one-time email/recovery tokens stored as hashes and atomically consumed.
- CSRF double-submit token on every state-changing `/api/v1` request; credentialed CORS for configured origins; Helmet security headers; bounded JSON/form bodies.
- Database-backed roles and permissions, ownership-scoped profile/watchlist/history/review/session queries, and parameterized Prisma queries.
- Redis distributed rate limits. Sensitive requests fail closed if the limit store is unavailable. The in-memory fallback is only allowed outside production.
- Pino request IDs and structured logs with authorization, cookie, password, and token fields redacted. User-facing errors do not include SQL or stack traces.
- HTTPS-only media URL validation with exact host allowlists and private/local address rejection. Public catalog responses omit media delivery URLs; playback requires a valid account subscription and a configured licensed provider.
- Object uploads use short-lived signed S3-compatible URLs, random private keys, exact content-type/size limits, and per-user avatar paths. Storage credentials stay on the server.
- Account deletion anonymizes account details, revokes sessions, and removes private history and watchlists. Admin changes create audit records.

## Production configuration

Use HTTPS and set `NODE_ENV=production`, `COOKIE_SECURE=true`, and a secure `COOKIE_SAME_SITE` value. Generate different random secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`; keep `.env` out of source control. Set `FRONTEND_URL` to the exact approved browser origin and `TRUST_PROXY` only to the number of trusted reverse-proxy hops.

Use managed PostgreSQL and Redis on private networks, TLS where supported, bounded connection pools, encrypted backups, and a tested restore process. Store SMTP, TMDB, S3, licensed video, and billing credentials in the hosting platform's secret store. Do not pass them through `VITE_` environment variables or build them into the frontend.

The Compose database password and JWT secrets are development-only values for local use. Replace them before exposing the stack beyond localhost. Create an initial administrator with a one-time `ADMIN_BOOTSTRAP_EMAIL` and strong `ADMIN_BOOTSTRAP_PASSWORD` while seeding; clear those bootstrap values after setup.

## Service boundaries

TMDB supplies metadata and artwork paths, not streaming files. Use an appropriately licensed metadata account and follow its attribution and commercial terms. The API does not scrape streaming sources. Playback stays unavailable until a server-side `VIDEO_PROVIDER_MODULE` issues an expiring URL on a host explicitly included in `MEDIA_ALLOWED_HOSTS`.

Subscription tables and playback entitlement checks are present, but a payment gateway is not configured by this repository. A production payment integration must validate signed provider webhooks on the server and update entitlements transactionally. Never accept payment status, roles, price, or ownership claims from the browser.

## Browser storage

Browser storage is only used for non-sensitive presentation preferences and recent searches. Do not put passwords, payment details, refresh/access tokens, or authorization state in localStorage or sessionStorage. Session cookies are HTTP-only; the XSRF cookie is readable by the frontend because it must be sent back in a header.

For security changes, run `npm run test:backend:security` and `npm run test:backend:integration`. E2E and load checks need a running, controlled environment. Do not run load tests against production without explicit capacity planning.
