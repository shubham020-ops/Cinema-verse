FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
COPY prisma7.config.js ./
RUN npm run db:generate
COPY src ./src

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package*.json ./
RUN npm ci --omit=dev
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma7.config.js ./
COPY --from=build --chown=node:node /app/src ./src
RUN mkdir -p /app/data/avatars && chown -R node:node /app/data
USER node
EXPOSE 3001
CMD ["npm", "start"]

