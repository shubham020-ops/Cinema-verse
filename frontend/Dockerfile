# Build with the repository root as the Docker context.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/
COPY admin/package.json ./admin/
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
RUN npm ci --workspace @cineverse/frontend --workspace @cineverse/shared --no-audit
COPY frontend ./frontend
COPY shared ./shared
ARG VITE_API_URL=/api/v1
ARG VITE_ADMIN_URL=
ARG VITE_FRONTEND_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_ADMIN_URL=$VITE_ADMIN_URL VITE_FRONTEND_URL=$VITE_FRONTEND_URL
RUN npm run build:frontend

FROM nginx:alpine
ENV API_UPSTREAM=http://127.0.0.1:3001
ENV NGINX_ENVSUBST_FILTER=^API_UPSTREAM$
COPY infrastructure/nginx/app.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
