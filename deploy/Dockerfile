FROM node:24-bookworm-slim AS node-base
RUN apt-get update && apt-get install -y --no-install-recommends openssl

FROM node-base AS backend-build
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --no-audit
COPY backend/prisma ./prisma
COPY backend/prisma.generate.config.js backend/prisma.deploy.config.js ./
RUN npx prisma generate --config prisma.generate.config.js && npm prune --omit=dev --no-audit
COPY backend/src ./src

FROM node-base AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend-build --chown=node:node /app ./
RUN mkdir -p /app/data/avatars /app/data/transcoded /app/data/originals && chown -R node:node /app/data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=8s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3001/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]

FROM api AS media
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg
USER node
HEALTHCHECK --interval=30s --timeout=8s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3002/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/media-worker.js"]

FROM node:24-bookworm-slim AS apps-build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/
COPY admin/package.json ./admin/
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
RUN npm ci --workspace @cineverse/frontend --workspace @cineverse/admin --workspace @cineverse/shared --no-audit
COPY frontend ./frontend
COPY admin ./admin
COPY shared ./shared
ARG VITE_API_URL=/api/v1
ARG VITE_ADMIN_URL=
ARG VITE_FRONTEND_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_ADMIN_URL=$VITE_ADMIN_URL VITE_FRONTEND_URL=$VITE_FRONTEND_URL
RUN npm run build:frontend && npm run build:admin

FROM node-base AS web
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend-build --chown=node:node /app/node_modules ./node_modules
COPY --from=backend-build --chown=node:node /app/package.json ./package.json
COPY --from=apps-build --chown=node:node /app/frontend/dist ./dist
COPY --chown=node:node deploy/web-server.js ./web-server.js
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "web-server.js"]

FROM web AS admin-web
COPY --from=apps-build --chown=node:node /app/admin/dist ./dist
