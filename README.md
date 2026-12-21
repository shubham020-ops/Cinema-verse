# Cineverse

Cineverse is a JavaScript monorepo with a customer streaming application, an independent administration application and an Express API. PostgreSQL, Prisma and Redis remain in the backend.

## Applications

| Application | Development URL | Location |
| --- | --- | --- |
| Customer | http://localhost:5173 | frontend/ |
| Admin | http://localhost:5174 | admin/ |
| API | http://localhost:3001/api/v1 | backend/ |

Admin includes the title editor and TMDB import flow, dashboard counts, user status, import jobs, audit records, system readiness and a read-only profile. Role editing, standalone genre and episode editors, watch-history analytics and queue-wide monitoring still require backend functionality.

## Local setup

Install Node.js 24 and npm. Configure the backend with your existing PostgreSQL and Redis instances and your deployment environment variables.

~~~powershell
Set-Location C:\Users\lenovo\Desktop\cinemaverse
npm ci
npm run db:generate
npm run dev
~~~

Run applications separately when needed.

~~~powershell
npm run dev:frontend
npm run dev:admin
npm run dev:backend
npm run worker:backend
~~~

The customer app shows a clearly labeled fictional catalog preview in development when API readiness is unavailable. Account operations and playback still require the backend. Production builds never use this preview.

## Builds and checks

~~~powershell
npm run lint
npm run build:frontend
npm run build:admin
npm run build:backend
npm run build
~~~


## Database

Existing Prisma models and migrations remain under backend/prisma. No migration is applied automatically by the new Compose configuration. Back up and review the target database before applying pending migrations.

~~~powershell
npm run db:migrate:deploy
~~~

Development migration and seed commands can modify database data. Use them only against an intended development database.

## Deployment

Build with npm run build. Docker Compose uses the root docker-compose.yml file or deploy/compose.production.yml for an external-service deployment. Compose references external volumes so existing data remains under explicit control.

## Layout

~~~text
frontend/          Customer React app, public assets
admin/             Independent admin React app
backend/           Express API, workers, Prisma schema and migrations
shared/            Shared client modules and Vite aliases
deploy/            Deployment targets and server utilities
infrastructure/    Nginx examples
scripts/           Development process runner
docker-compose.yml Root Compose configuration
package.json       Workspace commands
package-lock.json  Root workspace lockfile
~~~
