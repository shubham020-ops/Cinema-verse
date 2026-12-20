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

FROM node:24-bookworm-slim AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit
COPY index.html vite.config.js postcss.config.js tailwind.config.js ./
COPY src ./src
COPY public ./public
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM node-base AS web
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend-build --chown=node:node /app/node_modules ./node_modules
COPY --from=backend-build --chown=node:node /app/package.json ./package.json
COPY --from=web-build --chown=node:node /app/dist ./dist
COPY --chown=node:node deploy/web-server.js ./web-server.js
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "web-server.js"]
